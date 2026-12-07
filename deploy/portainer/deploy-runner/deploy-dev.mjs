import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { requestJson, updateStack, withPortainerTunnel } from './portainer.mjs';

const source = 'Saifer88/saas-gestionale';
const github = `https://api.github.com/repos/${source}`;

export async function deploy(env, request = fetch, wait = sleep) {
  const { GH_TOKEN, SOURCE_SHA, SOURCE_RUN_ID, SOURCE_RUN_ATTEMPT, PORTAINER_URL, PORTAINER_STACK_ID,
    PORTAINER_ENDPOINT_ID, PORTAINER_API_KEY } = env;
  if (!GH_TOKEN || !/^[a-f0-9]{40}$/.test(SOURCE_SHA ?? '') ||
      !/^[1-9]\d*$/.test(SOURCE_RUN_ID ?? '') ||
      (SOURCE_RUN_ATTEMPT && !/^[1-9]\d*$/.test(SOURCE_RUN_ATTEMPT)) ||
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
  const json = (url, options) => requestJson(request, url, options);

  const run = await json(`${github}/actions/runs/${SOURCE_RUN_ID}`, { headers: ghHeaders });
  if (run.head_sha !== SOURCE_SHA || run.head_branch !== 'master' || run.event !== 'push' ||
      run.path !== '.github/workflows/ci.yml' || run.repository?.full_name?.toLowerCase() !== source.toLowerCase()) {
    throw new Error('Source run does not match the requested master push');
  }
  if (SOURCE_RUN_ATTEMPT && String(run.run_attempt) !== SOURCE_RUN_ATTEMPT) {
    throw new Error('Source run attempt has been superseded');
  }
  const attemptPath = SOURCE_RUN_ATTEMPT ? `/attempts/${SOURCE_RUN_ATTEMPT}` : '';
  const jobs = await json(`${github}/actions/runs/${SOURCE_RUN_ID}${attemptPath}/jobs?per_page=100`,
    { headers: ghHeaders });
  for (const name of ['image', 'frontend-image']) {
    if (!jobs.jobs?.some(job => job.name === name && job.status === 'completed' && job.conclusion === 'success')) {
      throw new Error(`Required image job did not succeed: ${name}`);
    }
  }
  const head = await json(`${github}/commits/master`, { headers: ghHeaders });
  if (head.sha !== SOURCE_SHA) throw new Error('Refusing to deploy an outdated master commit');

  const tag = SOURCE_RUN_ATTEMPT
    ? `run-${SOURCE_RUN_ID}-${SOURCE_RUN_ATTEMPT}`
    : `sha-${SOURCE_SHA.slice(0, 7)}`;
  await updateStack({ origin, stackId: PORTAINER_STACK_ID, endpointId: PORTAINER_ENDPOINT_ID,
    apiKey: PORTAINER_API_KEY, stackName: 'gestionale-dev', imageTag: tag, request, wait,
    healthUrls: ['http://192.168.1.2:20205/q/health/ready', 'http://192.168.1.2:20201/healthz'] });
  console.log(`Dev deployment healthy: ${tag}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  withPortainerTunnel(process.env, deploy).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
