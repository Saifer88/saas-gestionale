import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { versionPattern } from '../../deploy/portainer/deploy-runner/release-images.mjs';

const source = 'Saifer88/saas-gestionale';
const approvalEnvironment = 'prod-promotion';

function latestHealthy(runs) {
  return runs.filter(healthy).sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
}

function healthy(run) {
  return run.event === 'repository_dispatch' && run.status === 'completed' && run.conclusion === 'success';
}

async function waitForDev(runs, title, pause) {
  for (let check = 0; check < 65; check++) {
    const deployments = runs('deploy-dev', '');
    const dev = deployments.find(run => run.event === 'repository_dispatch' && run.display_title === title);
    if (dev?.status === 'completed') {
      if (!healthy(dev)) throw new Error(`Dev deployment for this CI attempt finished with ${dev.conclusion}`);
      if (latestHealthy(deployments)?.display_title !== title)
        throw new Error('A newer healthy dev deployment has superseded this candidate.');
      return dev;
    }
    if (check < 64) await pause(30_000);
  }
  throw new Error('Timed out waiting for a healthy dev deployment of this CI attempt.');
}

function productionVersion(prodRuns, baseline) {
  const prod = latestHealthy(prodRuns);
  const releaseTitle = prod?.display_title?.startsWith('Deploy prod v');
  const current = releaseTitle ? prod.display_title.slice('Deploy prod v'.length) : baseline;
  const version = versionPattern.exec(current ?? '');
  if (!version) throw new Error('No recorded healthy prod version. Set PROD_BASELINE_VERSION to the verified production IMAGE_TAG.');
  const [, major, minor, patch] = version;
  return {
    current,
    suggestion: `${major}.${minor}.${BigInt(patch) + 1n}`,
    fromBaseline: !releaseTitle,
  };
}

function isNewer(requested, current) {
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

export async function prepare(env = process.env, read = gh, write = appendFileSync, pause = sleep) {
  const { DEPLOY_REPOSITORY, DEPLOY_STATUS_READ_TOKEN, GH_TOKEN, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY,
    PROD_BASELINE_VERSION, VERSION = '', AUTO_RUN_ID, AUTO_ATTEMPT, AUTO_SHA,
    APPROVED_RUN_ID, APPROVED_ATTEMPT, APPROVED_SHA } = env;
  const auto = Boolean(AUTO_RUN_ID || AUTO_ATTEMPT || AUTO_SHA);
  const approved = Boolean(APPROVED_RUN_ID || APPROVED_ATTEMPT || APPROVED_SHA);
  if (auto && (!/^[1-9]\d*$/.test(AUTO_RUN_ID ?? '') || !/^[1-9]\d*$/.test(AUTO_ATTEMPT ?? '') ||
      !/^[a-f0-9]{40}$/.test(AUTO_SHA ?? '') || VERSION !== '' || approved)) {
    throw new Error('Invalid automatic promotion source.');
  }
  if (approved && VERSION === '') throw new Error('An approved promotion must have a version.');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(DEPLOY_REPOSITORY ?? '') || !DEPLOY_STATUS_READ_TOKEN) {
    throw new Error('Configure PROD_DEPLOY_REPOSITORY and DEPLOY_STATUS_READ_TOKEN (Actions read on the deploy repository).');
  }
  if (VERSION !== '' && !versionPattern.test(VERSION))
    throw new Error('Specify a stable version X.Y.Z without the v prefix or leave it blank for a preview.');

  const root = `repos/${DEPLOY_REPOSITORY}/actions/workflows`;
  const runs = (name, status = '&status=success') => read(DEPLOY_STATUS_READ_TOKEN,
    `${root}/${name}.yml/runs?event=repository_dispatch${status}&per_page=100`).workflow_runs;
  const automaticDev = auto ? await waitForDev(runs, `Deploy dev ${AUTO_RUN_ID}/${AUTO_ATTEMPT} ${AUTO_SHA}`, pause) : null;
  const { current, suggestion, fromBaseline } = productionVersion(runs('deploy-prod'), PROD_BASELINE_VERSION);
  const version = auto ? suggestion : VERSION;
  write(GITHUB_STEP_SUMMARY, [
    '## Promozione in produzione',
    `- Ultima versione prod confermata: **${current}**${fromBaseline ? ' (baseline verificata in Portainer)' : ''}`,
    `- Prossima patch suggerita: **${suggestion}**`,
    version === ''
      ? '\nSolo anteprima: nessuna pubblicazione o deploy. Avvia di nuovo il workflow con la versione scelta.\n'
      : `- Versione ${auto ? 'proposta per approvazione' : 'richiesta'}: **${version}**\n`,
  ].join('\n'));
  if (version === '') return;
  if (!isNewer(version, current)) throw new Error(`Version must be newer than ${current}; suggested patch: ${suggestion}`);

  const dev = automaticDev ?? latestHealthy(runs('deploy-dev'));
  const match = /^Deploy dev ([1-9]\d*)\/([1-9]\d*) ([a-f0-9]{40})$/.exec(dev?.display_title ?? '');
  if (!match) throw new Error('No identifiable healthy dev deploy. Push to master with the updated deploy workflows.');
  const [, runId, attempt, sha] = match;
  if (approved && (runId !== APPROVED_RUN_ID || attempt !== APPROVED_ATTEMPT || sha !== APPROVED_SHA))
    throw new Error('The approved candidate is no longer the latest healthy dev deployment.');
  const url = `https://github.com/${source}/actions/runs/${runId}`;
  write(GITHUB_STEP_SUMMARY, `- Ultimo deploy dev riuscito: [CI ${runId}, tentativo ${attempt}](${url}) · \`${sha}\`\n`);
  const run = read(GH_TOKEN, `repos/${source}/actions/runs/${runId}`);
  if (run.head_sha !== sha || String(run.run_attempt) !== attempt ||
      run.event !== 'push' || run.head_branch !== 'master' || run.path !== '.github/workflows/ci.yml' ||
      run.status !== 'completed' || run.conclusion !== 'success') {
    throw new Error('The healthy dev deployment no longer matches a completed successful master CI attempt.');
  }
  const { artifacts } = read(GH_TOKEN, `repos/${source}/actions/runs/${runId}/artifacts?per_page=100`);
  for (const kind of ['backend', 'frontend']) {
    if (!artifacts?.some(item => item.name === `${kind}-digest-${attempt}` && item.expired === false)) {
      throw new Error(`Missing ${kind} digest for the healthy dev attempt. Deploy a fresh CI build to dev.`);
    }
  }
  const environment = read(GH_TOKEN, `repos/${source}/environments/${approvalEnvironment}`);
  if (!environment.protection_rules?.some(rule => rule.type === 'required_reviewers' && rule.reviewers?.length > 0)) {
    throw new Error(`Configure Required reviewers on the ${approvalEnvironment} environment before promoting.`);
  }
  if (!approved) write(GITHUB_OUTPUT, `run_id=${runId}\nattempt=${attempt}\nsha=${sha}\nversion=${version}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await prepare();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
