import assert from 'node:assert/strict';
import test from 'node:test';
import { prepare } from './prepare-promotion.mjs';

const sha = 'b'.repeat(40);
const run = (display_title, updated_at, extra = {}) => ({
  display_title, updated_at, event: 'repository_dispatch', status: 'completed', conclusion: 'success', ...extra,
});
const deployed = run(`Deploy dev 123/2 ${sha}`, '2026-12-07T10:02:00Z');
const healthyProd = run('Deploy prod v1.10.9', '2026-12-07T09:50:00Z');

function fixture({ dev = [deployed], prod = [healthyProd], baseline, version, extraEnv, pause } = {}) {
  const calls = [];
  const writes = [];
  const env = {
    DEPLOY_REPOSITORY: 'Saifer88/deploy', DEPLOY_STATUS_READ_TOKEN: 'deploy-read', GH_TOKEN: 'source-read',
    GITHUB_OUTPUT: 'output', GITHUB_STEP_SUMMARY: 'summary', PROD_BASELINE_VERSION: baseline, VERSION: version,
    ...extraEnv,
  };
  const read = (token, endpoint) => {
    calls.push({ token, endpoint });
    if (endpoint.includes('/deploy-prod.yml/')) return { workflow_runs: prod };
    if (endpoint.includes('/deploy-dev.yml/')) return { workflow_runs: dev };
    if (endpoint.endsWith('/runs/123')) return {
      head_sha: sha, run_attempt: 2, event: 'push', head_branch: 'master',
      path: '.github/workflows/ci.yml', status: 'completed', conclusion: 'success',
    };
    if (endpoint.includes('/runs/123/artifacts')) return {
      artifacts: ['backend-digest-2', 'frontend-digest-2'].map(name => ({ name, expired: false })),
    };
    if (endpoint.endsWith('/environments/prod-promotion')) return {
      protection_rules: [{ type: 'required_reviewers', reviewers: [{}] }],
    };
    throw new Error(`Unexpected request: ${endpoint}`);
  };
  return { calls, writes, execute: () => prepare(env, read, (...args) => writes.push(args), pause) };
}

test('uses the last healthy deployments, not failed, pending or older runs', async () => {
  const { execute, writes } = fixture({
    version: '1.10.10',
    dev: [
      run(`Deploy dev 121/1 ${sha}`, '2026-12-07T09:10:00Z'),
      run(`Deploy dev 124/1 ${sha}`, '2026-12-07T11:00:00Z', { conclusion: 'failure' }),
      deployed,
    ],
    prod: [
      healthyProd,
      run('Deploy prod v1.10.10', '2026-12-07T12:00:00Z', { status: 'in_progress', conclusion: null }),
    ],
  });
  await execute();
  assert.match(writes[0][1], /Ultima versione prod confermata: \*\*1\.10\.9\*\*/);
  assert.deepEqual(writes.at(-1), ['output', `run_id=123\nattempt=2\nsha=${sha}\nversion=1.10.10\n`]);
  await assert.rejects(fixture({ version: '1.9.99' }).execute(), /must be newer/);
});

test('a blank version previews the patch without checking dev, approval or emitting publish outputs', async () => {
  const { execute, calls, writes } = fixture({ version: '', dev: [] });
  await execute();
  assert.deepEqual(calls.map(call => call.token), ['deploy-read']);
  assert.match(calls[0].endpoint, /deploy-prod\.yml/);
  assert.deepEqual(writes.map(([file]) => file), ['summary']);
  assert.match(writes[0][1], /Prossima patch suggerita: \*\*1\.10\.10\*\*/);
  assert.match(writes[0][1], /Solo anteprima: nessuna pubblicazione o deploy/);
});

test('preview of a legacy deployment requires a verified baseline', async () => {
  const legacy = run('deploy-prod', '2026-12-07T09:00:00Z');
  await assert.rejects(fixture({ prod: [legacy] }).execute(), /PROD_BASELINE_VERSION/);
  const { execute, writes } = fixture({ prod: [legacy], baseline: '0.1.6' });
  await execute();
  assert.match(writes[0][1], /0\.1\.6\*\* \(baseline verificata in Portainer\)/);
  assert.match(writes[0][1], /Prossima patch suggerita: \*\*0\.1\.7\*\*/);
});

const auto = { AUTO_RUN_ID: '123', AUTO_ATTEMPT: '2', AUTO_SHA: sha };

test('automatically proposes the next patch only after the exact dev attempt is healthy', async () => {
  const dev = [run(`Deploy dev 123/1 ${sha}`, '2026-12-07T10:01:00Z')];
  const { execute, writes } = fixture({
    dev, extraEnv: auto,
    pause: async () => dev.push(deployed),
  });
  await execute();
  assert.match(writes[0][1], /Versione proposta per approvazione: \*\*1\.10\.10\*\*/);
  assert.deepEqual(writes.at(-1), ['output', `run_id=123\nattempt=2\nsha=${sha}\nversion=1.10.10\n`]);
});

test('does not stage a failed or superseded dev deploy', async () => {
  for (const [dev, error] of [
    [[{ ...deployed, conclusion: 'failure' }], /finished with failure/],
    [[deployed, run(`Deploy dev 124/1 ${sha}`, '2026-12-07T11:00:00Z')], /superseded/],
  ]) {
    const { execute, writes } = fixture({ dev, extraEnv: auto });
    await assert.rejects(execute(), error);
    assert.deepEqual(writes, []);
  }
});

test('times out without staging a different attempt of the same commit', async () => {
  const { execute, writes } = fixture({
    dev: [run(`Deploy dev 123/1 ${sha}`, '2026-12-07T10:01:00Z')],
    extraEnv: auto,
    pause: async () => {},
  });
  await assert.rejects(execute(), /Timed out waiting/);
  assert.deepEqual(writes, []);
});

test('does not publish an approved candidate that changed while awaiting approval', async () => {
  const { execute, writes } = fixture({
    version: '1.10.10', extraEnv: { APPROVED_RUN_ID: '122', APPROVED_ATTEMPT: '2', APPROVED_SHA: sha },
  });
  await assert.rejects(execute(), /no longer the latest healthy dev deployment/);
  assert.ok(writes.every(([file]) => file === 'summary'));
});
