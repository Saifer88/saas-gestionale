import assert from 'node:assert/strict';
import test from 'node:test';
import { isNewer, promotionCandidate } from './prepare-promotion.mjs';

const sha = 'b'.repeat(40);
const run = (display_title, updated_at, extra = {}) => ({
  display_title, updated_at, event: 'repository_dispatch', status: 'completed', conclusion: 'success', ...extra,
});
const deployed = run(`Deploy dev 123/2 ${sha}`, '2026-12-07T10:02:00Z');

test('uses the last healthy deployments, not failed, pending or older runs', () => {
  const result = promotionCandidate([
    run(`Deploy dev 121/1 ${sha}`, '2026-12-07T09:10:00Z'),
    run(`Deploy dev 124/1 ${sha}`, '2026-12-07T11:00:00Z', { conclusion: 'failure' }),
    deployed,
  ], [
    run('Deploy prod v1.10.9', '2026-12-07T09:50:00Z'),
    run('Deploy prod v1.10.10', '2026-12-07T12:00:00Z', { status: 'in_progress', conclusion: null }),
  ], '0.1.6');
  assert.deepEqual(result, {
    runId: '123', attempt: '2', sha, current: '1.10.9', suggestion: '1.10.10', fromBaseline: false,
  });
  assert.equal(isNewer(result.suggestion, result.current), true);
  assert.equal(isNewer('1.9.99', result.current), false);
  assert.equal(isNewer(result.current, result.current), false);
});

test('requires identifiable dev metadata and an explicit baseline for legacy prod runs', () => {
  const legacy = run('deploy-prod', '2026-12-07T09:00:00Z');
  assert.throws(() => promotionCandidate([deployed], [legacy]), /PROD_BASELINE_VERSION/);
  assert.throws(() => promotionCandidate([], [legacy], '0.1.6'), /healthy dev deploy/);
  const result = promotionCandidate([deployed], [legacy], '0.1.6');
  assert.equal(result.suggestion, '0.1.7');
  assert.equal(result.fromBaseline, true);
});
