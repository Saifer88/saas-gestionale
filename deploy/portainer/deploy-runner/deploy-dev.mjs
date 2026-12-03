import { setTimeout as sleep } from 'node:timers/promises';
import { createConnection, createServer } from 'node:net';
import { pathToFileURL } from 'node:url';

const source = 'Saifer88/saas-gestionale';
const github = `https://api.github.com/repos/${source}`;

export async function startPortainerTunnel(portainerUrl, targetUrl) {
  const portainer = new URL(portainerUrl);
  const target = new URL(targetUrl);
  if (portainer.origin !== 'https://localhost' || portainer.pathname !== '/' ||
      portainer.username || portainer.password || portainer.search || portainer.hash ||
      target.protocol !== 'https:' || target.username || target.password ||
      target.pathname !== '/' || target.search || target.hash) {
    throw new Error('Tunnel requires PORTAINER_URL=https://localhost and an HTTPS target origin');
  }
  const sockets = new Set();
  const server = createServer(client => {
    const upstream = createConnection({ host: target.hostname, port: target.port || 443 });
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
      socket.on('error', () => {
        client.destroy();
        upstream.destroy();
      });
    }
    client.pipe(upstream).pipe(client);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  return {
    url: `https://localhost:${server.address().port}`,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    },
  };
}

export async function deploy(env, request = fetch, wait = sleep) {
  const { GH_TOKEN, SOURCE_SHA, SOURCE_RUN_ID, PORTAINER_URL, PORTAINER_STACK_ID,
    PORTAINER_ENDPOINT_ID, PORTAINER_API_KEY } = env;
  if (!GH_TOKEN || !/^[a-f0-9]{40}$/.test(SOURCE_SHA ?? '') ||
      !/^[1-9]\d*$/.test(SOURCE_RUN_ID ?? '') ||
      !/^[1-9]\d*$/.test(PORTAINER_STACK_ID ?? '') ||
      !/^[1-9]\d*$/.test(PORTAINER_ENDPOINT_ID ?? '') || !PORTAINER_API_KEY) {
    throw new Error('Missing or invalid deployment configuration');
  }
  const portainer = new URL(PORTAINER_URL);
  if (portainer.protocol !== 'https:' || portainer.username || portainer.password ||
      portainer.pathname !== '/' || portainer.search || portainer.hash) {
    throw new Error('PORTAINER_URL must be an HTTPS origin without credentials or path');
  }
  const origin = portainer.origin;
  const ghHeaders = {
    Authorization: `Bearer ${GH_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const portainerHeaders = { 'X-API-Key': PORTAINER_API_KEY };

  async function json(url, options = {}) {
    const response = await request(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`Request failed: ${new URL(url).pathname} (HTTP ${response.status})`);
    return response.json();
  }

  const run = await json(`${github}/actions/runs/${SOURCE_RUN_ID}`, { headers: ghHeaders });
  if (run.head_sha !== SOURCE_SHA || run.head_branch !== 'master' || run.event !== 'push' ||
      run.path !== '.github/workflows/ci.yml' || run.repository?.full_name?.toLowerCase() !== source.toLowerCase()) {
    throw new Error('Source run does not match the requested master push');
  }
  const jobs = await json(`${github}/actions/runs/${SOURCE_RUN_ID}/jobs?per_page=100`, { headers: ghHeaders });
  for (const name of ['image', 'frontend-image']) {
    if (!jobs.jobs?.some(job => job.name === name && job.status === 'completed' && job.conclusion === 'success')) {
      throw new Error(`Required image job did not succeed: ${name}`);
    }
  }
  const head = await json(`${github}/commits/master`, { headers: ghHeaders });
  if (head.sha !== SOURCE_SHA) throw new Error('Refusing to deploy an outdated master commit');

  const stackUrl = `${origin}/api/stacks/${PORTAINER_STACK_ID}`;
  const stack = await json(stackUrl, { headers: portainerHeaders });
  if (stack.Name !== 'gestionale-dev' || stack.EndpointId !== Number(PORTAINER_ENDPOINT_ID) ||
      stack.Type !== 2 || !Array.isArray(stack.Env)) {
    throw new Error('Expected the gestionale-dev Docker Compose stack on the configured endpoint');
  }
  if (stack.Status !== 1) throw new Error('The dev stack is not active');
  if (stack.Env.filter(item => item.name === 'IMAGE_TAG').length !== 1) {
    throw new Error('Stack must contain exactly one IMAGE_TAG variable');
  }
  const file = await json(`${stackUrl}/file`, { headers: portainerHeaders });
  if (typeof file.StackFileContent !== 'string' || !file.StackFileContent.trim()) {
    throw new Error('Portainer returned an empty stack file');
  }
  const tag = `sha-${SOURCE_SHA.slice(0, 7)}`;
  const payload = {
    StackFileContent: file.StackFileContent,
    Env: stack.Env.map(item => item.name === 'IMAGE_TAG' ? { ...item, value: tag } : item),
    PullImage: true,
    RepullImageAndRedeploy: true,
    Prune: false,
  };
  let updated = await json(`${stackUrl}?endpointId=${PORTAINER_ENDPOINT_ID}`, {
    method: 'PUT',
    headers: { ...portainerHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const deadline = Date.now() + 15 * 60 * 1000;
  while (updated.Status === 3 && Date.now() < deadline) {
    await wait(5000);
    updated = await json(stackUrl, { headers: portainerHeaders });
  }
  if (updated.Status !== 1) throw new Error(`Portainer deployment did not complete successfully (status ${updated.Status})`);
  for (const url of ['http://192.168.1.2:20205/q/health/ready', 'http://192.168.1.2:20201/healthz']) {
    let healthy = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        const response = await request(url, { signal: AbortSignal.timeout(3000) });
        if (response.ok) { healthy = true; break; }
      } catch (error) {
        if (!(error instanceof TypeError) && error.name !== 'TimeoutError') throw error;
      }
      await wait(5000);
    }
    if (!healthy) throw new Error(`Health check failed: ${url}`);
  }
  console.log(`Dev deployment healthy: ${tag}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const run = async () => {
    const target = process.env.PORTAINER_TUNNEL_TARGET;
    if (!target) return deploy(process.env);
    const { setDefaultResultOrder } = await import('node:dns');
    setDefaultResultOrder('ipv4first');
    const tunnel = await startPortainerTunnel(process.env.PORTAINER_URL, target);
    try {
      await deploy({ ...process.env, PORTAINER_URL: tunnel.url });
    } finally {
      await tunnel.close();
    }
  };
  run().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
