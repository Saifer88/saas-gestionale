import { createConnection, createServer } from 'node:net';

export async function requestJson(request, url, options = {}) {
  const response = await request(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Request failed: ${new URL(url).pathname} (HTTP ${response.status})`);
  return response.json();
}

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

export async function withPortainerTunnel(env, deploy) {
  if (!env.PORTAINER_TUNNEL_TARGET) return deploy(env);
  const { setDefaultResultOrder } = await import('node:dns');
  setDefaultResultOrder('ipv4first');
  const tunnel = await startPortainerTunnel(env.PORTAINER_URL, env.PORTAINER_TUNNEL_TARGET);
  try {
    await deploy({ ...env, PORTAINER_URL: tunnel.url });
  } finally {
    await tunnel.close();
  }
}

export async function updateStack({ origin, stackId, endpointId, apiKey, stackName,
  imageTag, healthUrls, request, wait, validateTag = () => {} }) {
  const headers = { 'X-API-Key': apiKey };
  const stackUrl = `${origin}/api/stacks/${stackId}`;
  const json = (url, options) => requestJson(request, url, options);
  const stack = await json(stackUrl, { headers });
  if (stack.Name !== stackName || stack.EndpointId !== Number(endpointId) ||
      stack.Type !== 2 || !Array.isArray(stack.Env)) {
    throw new Error(`Expected the ${stackName} Docker Compose stack on the configured endpoint`);
  }
  if (stack.Status !== 1) throw new Error(`The ${stackName} stack is not active`);
  const tags = stack.Env.filter(item => item.name === 'IMAGE_TAG');
  if (tags.length !== 1) throw new Error('Stack must contain exactly one IMAGE_TAG variable');
  validateTag(tags[0].value, imageTag);
  const file = await json(`${stackUrl}/file`, { headers });
  if (typeof file.StackFileContent !== 'string' || !file.StackFileContent.trim()) {
    throw new Error('Portainer returned an empty stack file');
  }
  const payload = {
    StackFileContent: file.StackFileContent,
    Env: stack.Env.map(item => item.name === 'IMAGE_TAG' ? { ...item, value: imageTag } : item),
    PullImage: true,
    RepullImageAndRedeploy: true,
    Prune: false,
  };
  let updated = await json(`${stackUrl}?endpointId=${endpointId}`, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const deadline = Date.now() + 15 * 60 * 1000;
  while (updated.Status === 3 && Date.now() < deadline) {
    await wait(5000);
    updated = await json(stackUrl, { headers });
  }
  if (updated.Status !== 1) throw new Error(`Portainer deployment did not complete successfully (status ${updated.Status})`);
  for (const url of healthUrls) {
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
}
