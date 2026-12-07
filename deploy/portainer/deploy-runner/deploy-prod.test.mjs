import assert from 'node:assert/strict';
import test from 'node:test';
import { deploy, rejectDowngrade } from './deploy-prod.mjs';

const sha = 'a'.repeat(40);
const backendDigest = `sha256:${'b'.repeat(64)}`;
const frontendDigest = `sha256:${'f'.repeat(64)}`;
const env = {
  GH_TOKEN: 'source-token', SOURCE_SHA: sha, SOURCE_RUN_ID: '123', SOURCE_TAG: 'v1.2.3',
  BACKEND_DIGEST: backendDigest, FRONTEND_DIGEST: frontendDigest,
  PORTAINER_URL: 'https://localhost:9443', PORTAINER_STACK_ID: '7',
  PORTAINER_ENDPOINT_ID: '1', PORTAINER_API_KEY: 'portainer-key',
};

function fixture(overrides = {}) {
  const calls = [];
  const run = { head_sha: sha, head_branch: 'master', event: 'push', status: 'completed', conclusion: 'success',
    path: '.github/workflows/ci.yml', repository: { full_name: 'Saifer88/saas-gestionale' } };
  const jobs = { jobs: ['image', 'frontend-image'].map(name => ({
    name, status: 'completed', conclusion: 'success',
  })) };
  const stack = { Name: 'gestionale-prod', EndpointId: 1, Type: 2, Status: 1,
    Env: [{ name: 'IMAGE_TAG', value: '1.2.2' }, { name: 'POSTGRES_PASSWORD', value: 'private' }] };
  const request = async (url, options = {}) => {
    calls.push({ url, options });
    const path = new URL(url).pathname;
    let value;
    if (path.endsWith('/actions/runs/123/jobs')) value = overrides.jobs ?? jobs;
    else if (path.endsWith('/actions/runs/123')) value = overrides.run ?? run;
    else if (path.endsWith('/commits/v1.2.3')) value = { sha: overrides.tagSha ?? sha };
    else if (url.startsWith('https://ghcr.io/token?')) value = { token: 'registry-token' };
    else if (path.includes('/manifests/')) {
      assert.equal(options.method, 'HEAD');
      assert.equal(options.headers.Authorization, 'Bearer registry-token');
      const digest = path.includes('frontend') ? (overrides.frontendDigest ?? frontendDigest) : backendDigest;
      return new Response(null, { headers: { 'docker-content-digest': digest } });
    }
    else if (path.endsWith('/api/stacks/7/file')) value = { StackFileContent: 'services: {}' };
    else if (path.endsWith('/api/stacks/7') && options.method === 'PUT') value = { Status: 1 };
    else if (path.endsWith('/api/stacks/7')) value = overrides.stack ?? stack;
    else if (path.endsWith('/healthz') || path.endsWith('/q/health/ready')) {
      return new Response('', { status: overrides.unhealthy ? 503 : 200 });
    }
    else throw new Error(`Unexpected request: ${url}`);
    return Response.json(value);
  };
  return { calls, request };
}

test('deploys a verified release to prod while preserving stack variables', async () => {
  const { calls, request } = fixture();
  await deploy(env, request, async () => {});
  const update = calls.find(call => call.options.method === 'PUT');
  const payload = JSON.parse(update.options.body);
  assert.equal(payload.Env.find(item => item.name === 'IMAGE_TAG').value, '1.2.3');
  assert.equal(payload.Env.find(item => item.name === 'POSTGRES_PASSWORD').value, 'private');
  assert.equal(payload.PullImage, true);
  assert.deepEqual(calls.filter(call => call.url.includes('/health')).map(call => call.url),
    ['http://192.168.1.2:20206/q/health/ready', 'http://192.168.1.2:20202/healthz']);
});

test('rejects invalid tags, unverified runs, failed builds and moved tags', async () => {
  const invalid = fixture();
  await assert.rejects(deploy({ ...env, SOURCE_TAG: 'v1.2.3-rc.1' }, invalid.request), /invalid/);
  assert.equal(invalid.calls.length, 0);
  for (const overrides of [
    { run: { head_sha: sha, head_branch: 'v1.2.3', event: 'push' } },
    { jobs: { jobs: [{ name: 'image', status: 'completed', conclusion: 'success' }] } },
    { tagSha: 'b'.repeat(40) },
  ]) {
    const { calls, request } = fixture(overrides);
    await assert.rejects(deploy(env, request, async () => {}));
    assert.equal(calls.some(call => call.url.includes('/api/stacks/')), false);
  }
});

test('refuses to update the stack if a release image points to a different digest', async () => {
  const { calls, request } = fixture({ frontendDigest: backendDigest });
  await assert.rejects(deploy(env, request, async () => {}), /do not match the verified manifest digests/);
  assert.equal(calls.some(call => call.url.includes('/api/stacks/')), false);
});

test('rejects dev stacks and production downgrades before updating', async () => {
  for (const stack of [
    { Name: 'gestionale-dev', EndpointId: 1, Type: 2, Status: 1, Env: [] },
    { Name: 'gestionale-prod', EndpointId: 1, Type: 2, Status: 1, Env: [{ name: 'IMAGE_TAG', value: '1.3.0' }] },
    { Name: 'gestionale-prod', EndpointId: 1, Type: 2, Status: 1, Env: [{ name: 'IMAGE_TAG', value: 'master' }] },
  ]) {
    const { calls, request } = fixture({ stack });
    await assert.rejects(deploy(env, request, async () => {}));
    assert.equal(calls.some(call => call.options.method === 'PUT'), false);
  }
});

test('compares versions numerically, allows retries and rejects invalid existing tags', () => {
  assert.doesNotThrow(() => rejectDowngrade('1.9.9', '1.10.0'));
  assert.doesNotThrow(() => rejectDowngrade('1.2.3', '1.2.3'));
  assert.throws(() => rejectDowngrade('1.10.0', '1.9.99'), /older/);
  assert.throws(() => rejectDowngrade('1.02.0', '1.3.0'), /complete stable version/);
});

test('reports an unhealthy production deployment after the update', async () => {
  const { calls, request } = fixture({ unhealthy: true });
  await assert.rejects(deploy(env, request, async () => {}), /Health check failed/);
  assert.equal(calls.some(call => call.options.method === 'PUT'), true);
});
