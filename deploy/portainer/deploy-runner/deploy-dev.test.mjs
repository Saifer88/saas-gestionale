import assert from 'node:assert/strict';
import { createConnection, createServer } from 'node:net';
import test from 'node:test';
import { deploy } from './deploy-dev.mjs';
import { startPortainerTunnel } from './portainer.mjs';

const sha = 'a'.repeat(40);
const env = {
  GH_TOKEN: 'source-token', SOURCE_SHA: sha, SOURCE_RUN_ID: '123',
  PORTAINER_URL: 'https://192.168.1.2:9443', PORTAINER_STACK_ID: '7',
  PORTAINER_ENDPOINT_ID: '1', PORTAINER_API_KEY: 'portainer-key',
};

function fixture(overrides = {}) {
  const calls = [];
  const run = { head_sha: sha, head_branch: 'master', event: 'push', run_attempt: 2,
    path: '.github/workflows/ci.yml', repository: { full_name: 'Saifer88/saas-gestionale' } };
  const jobs = { jobs: ['image', 'frontend-image'].map(name => ({
    name, status: 'completed', conclusion: 'success',
  })) };
  const stack = { Name: 'gestionale-dev', EndpointId: 1, Type: 2, Status: 1,
    Env: [{ name: 'IMAGE_TAG', value: 'master' }, { name: 'POSTGRES_PASSWORD', value: 'private' }] };
  let stackReads = 0;
  const request = async (url, options = {}) => {
    calls.push({ url, options });
    const path = new URL(url).pathname;
    let value;
    if (path.endsWith('/actions/runs/123/jobs') || path.endsWith('/actions/runs/123/attempts/2/jobs'))
      value = overrides.jobs ?? jobs;
    else if (path.endsWith('/actions/runs/123')) value = overrides.run ?? run;
    else if (path.endsWith('/commits/master')) value = { sha: overrides.head ?? sha };
    else if (path.endsWith('/api/stacks/7/file')) value = { StackFileContent: 'services: {}' };
    else if (path.endsWith('/api/stacks/7') && options.method === 'PUT') value = overrides.update ?? { Status: 1 };
    else if (path.endsWith('/api/stacks/7')) {
      stackReads++;
      value = stackReads > 1 && overrides.afterUpdate ? overrides.afterUpdate : overrides.stack ?? stack;
    }
    else if (path.endsWith('/healthz') || path.endsWith('/q/health/ready')) return new Response('', { status: 200 });
    else throw new Error(`Unexpected request: ${url}`);
    return Response.json(value);
  };
  return { calls, request };
}

test('deploys the verified commit and preserves stack variables', async () => {
  const { calls, request } = fixture();
  await deploy(env, request, async () => {});
  const update = calls.find(call => call.options.method === 'PUT');
  const payload = JSON.parse(update.options.body);
  assert.equal(payload.Env.find(item => item.name === 'IMAGE_TAG').value, 'sha-aaaaaaa');
  assert.equal(payload.Env.find(item => item.name === 'POSTGRES_PASSWORD').value, 'private');
  assert.equal(payload.PullImage, true);
  assert.equal(update.options.redirect, 'error');
});

test('rejects failed image builds and stale commits before contacting Portainer', async () => {
  for (const overrides of [
    { jobs: { jobs: [{ name: 'image', status: 'completed', conclusion: 'success' }] } },
    { head: 'b'.repeat(40) },
  ]) {
    const { calls, request } = fixture(overrides);
    await assert.rejects(deploy(env, request, async () => {}));
    assert.equal(calls.some(call => call.url.includes('/api/stacks/')), false);
  }
});

test('deploys the candidate of the verified CI attempt and rejects superseded attempts', async () => {
  const { calls, request } = fixture();
  await assert.rejects(deploy({ ...env, SOURCE_RUN_ATTEMPT: '1' }, request), /superseded/);
  assert.equal(calls.some(call => call.url.includes('/api/stacks/')), false);

  await deploy({ ...env, SOURCE_RUN_ATTEMPT: '2' }, request, async () => {});
  assert.ok(calls.some(call => call.url.includes('/attempts/2/jobs')));
  const update = calls.find(call => call.options.method === 'PUT');
  assert.equal(JSON.parse(update.options.body).Env.find(item => item.name === 'IMAGE_TAG').value, 'run-123-2');
});

test('does not modify an unexpected stack or accept a failed deployment', async () => {
  const wrong = fixture({ stack: { Name: 'gestionale-prod', EndpointId: 1, Type: 2, Status: 1, Env: [] } });
  await assert.rejects(deploy(env, wrong.request, async () => {}), /Expected the gestionale-dev/);
  assert.equal(wrong.calls.some(call => call.options.method === 'PUT'), false);
  const failed = fixture({ update: { Status: 4 } });
  await assert.rejects(deploy(env, failed.request, async () => {}), /did not complete successfully/);
});

test('waits for asynchronous Portainer deployment to finish', async () => {
  const { calls, request } = fixture({ update: { Status: 3 }, afterUpdate: { Status: 1 } });
  await deploy(env, request, async () => {});
  assert.equal(calls.filter(call => new URL(call.url).pathname === '/api/stacks/7').length, 3);
});

test('tunnels bytes to the configured endpoint and closes cleanly', async () => {
  const upstream = createServer(socket => socket.pipe(socket));
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const tunnel = await startPortainerTunnel('https://localhost', `https://127.0.0.1:${upstream.address().port}`);
  try {
    const result = await new Promise((resolve, reject) => {
      const client = createConnection({ host: '127.0.0.1', port: Number(new URL(tunnel.url).port) });
      client.on('connect', () => client.write('test'));
      client.on('data', data => { client.end(); resolve(data.toString()); });
      client.on('error', reject);
    });
    assert.equal(result, 'test');
  } finally {
    await tunnel.close();
    await new Promise(resolve => upstream.close(resolve));
  }
});

test('rejects unsafe tunnel URLs', async () => {
  for (const [url, target] of [
    ['https://192.168.1.2', 'https://192.168.1.2:9443'],
    ['https://localhost', 'http://192.168.1.2:9000'],
    ['https://localhost', 'https://192.168.1.2:9443/path'],
    ['https://localhost', 'https://user@192.168.1.2:9443'],
  ]) {
    await assert.rejects(startPortainerTunnel(url, target), /Tunnel requires/);
  }
});
