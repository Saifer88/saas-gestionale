import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { versionPattern } from '../../deploy/portainer/deploy-runner/release-images.mjs';

const source = 'Saifer88/saas-gestionale';
const approvalEnvironment = 'prod-promotion';

function latestHealthy(runs) {
  return runs.filter(run => run.event === 'repository_dispatch' && run.status === 'completed' &&
    run.conclusion === 'success').sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
}

export function promotionCandidate(devRuns, prodRuns, baseline) {
  const dev = latestHealthy(devRuns);
  const match = /^Deploy dev ([1-9]\d*)\/([1-9]\d*) ([a-f0-9]{40})$/.exec(dev?.display_title ?? '');
  if (!match) throw new Error('No identifiable healthy dev deploy. Push to master with the updated deploy workflows.');
  const prod = latestHealthy(prodRuns);
  const releaseTitle = prod?.display_title?.startsWith('Deploy prod v');
  const current = releaseTitle ? prod.display_title.slice('Deploy prod v'.length) : baseline;
  const version = versionPattern.exec(current ?? '');
  if (!version) throw new Error('No recorded healthy prod version. Set PROD_BASELINE_VERSION to the verified production IMAGE_TAG.');
  const [, major, minor, patch] = version;
  return {
    runId: match[1], attempt: match[2], sha: match[3], current,
    suggestion: `${major}.${minor}.${BigInt(patch) + 1n}`,
    fromBaseline: !releaseTitle,
  };
}

export function isNewer(requested, current) {
  const parts = versionPattern.exec(requested ?? '');
  if (!parts) return false;
  const previous = current.split('.');
  for (let i = 0; i < previous.length; i++) {
    const diff = BigInt(parts[i + 1]) - BigInt(previous[i]);
    if (diff !== 0n) return diff > 0n;
  }
  return false;
}

function gh(token, endpoint) {
  return JSON.parse(execFileSync('gh', ['api', endpoint], {
    env: { ...process.env, GH_TOKEN: token }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
  }));
}

function prepare() {
  const { DEPLOY_REPOSITORY, DEPLOY_STATUS_READ_TOKEN, GH_TOKEN, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY,
    PROD_BASELINE_VERSION, VERSION } = process.env;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(DEPLOY_REPOSITORY ?? '') || !DEPLOY_STATUS_READ_TOKEN) {
    throw new Error('Configure PROD_DEPLOY_REPOSITORY and DEPLOY_STATUS_READ_TOKEN (Actions read on the deploy repository).');
  }
  if (!versionPattern.test(VERSION ?? '')) throw new Error('Specify a stable version X.Y.Z without the v prefix.');

  const root = `repos/${DEPLOY_REPOSITORY}/actions/workflows`;
  const runs = name => gh(DEPLOY_STATUS_READ_TOKEN,
    `${root}/${name}.yml/runs?event=repository_dispatch&status=success&per_page=100`).workflow_runs;
  const candidate = promotionCandidate(runs('deploy-dev'), runs('deploy-prod'), PROD_BASELINE_VERSION);
  const { runId, attempt, sha, current, suggestion, fromBaseline } = candidate;
  const url = `https://github.com/${source}/actions/runs/${runId}`;
  appendFileSync(GITHUB_STEP_SUMMARY, [
    '## Promozione in produzione',
    `- Ultima versione prod confermata: **${current}**${fromBaseline ? ' (baseline verificata in Portainer)' : ''}`,
    `- Prossima patch suggerita: **${suggestion}**`,
    `- Versione richiesta: **${VERSION}**`,
    `- Ultimo deploy dev riuscito: [CI ${runId}, tentativo ${attempt}](${url}) · \`${sha}\``,
    '',
  ].join('\n'));
  if (!isNewer(VERSION, current)) throw new Error(`Version must be newer than ${current}; suggested patch: ${suggestion}`);
  const run = gh(GH_TOKEN, `repos/${source}/actions/runs/${runId}`);
  if (run.head_sha !== sha || String(run.run_attempt) !== attempt ||
      run.event !== 'push' || run.head_branch !== 'master' || run.path !== '.github/workflows/ci.yml' ||
      run.status !== 'completed' || run.conclusion !== 'success') {
    throw new Error('The healthy dev deployment no longer matches a completed successful master CI attempt.');
  }
  const { artifacts } = gh(GH_TOKEN, `repos/${source}/actions/runs/${runId}/artifacts?per_page=100`);
  for (const kind of ['backend', 'frontend']) {
    if (!artifacts?.some(item => item.name === `${kind}-digest-${attempt}` && item.expired === false)) {
      throw new Error(`Missing ${kind} digest for the healthy dev attempt. Deploy a fresh CI build to dev.`);
    }
  }
  const environment = gh(GH_TOKEN, `repos/${source}/environments/${approvalEnvironment}`);
  if (!environment.protection_rules?.some(rule => rule.type === 'required_reviewers' && rule.reviewers?.length > 0)) {
    throw new Error(`Configure Required reviewers on the ${approvalEnvironment} environment before promoting.`);
  }
  appendFileSync(GITHUB_OUTPUT, `run_id=${runId}\nattempt=${attempt}\nsha=${sha}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    prepare();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
