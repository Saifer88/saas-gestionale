import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { requestJson, updateStack, withPortainerTunnel } from './portainer.mjs';
import { digestPattern, releaseDigest, releaseImages, versionPattern } from './release-images.mjs';

const source = 'Saifer88/saas-gestionale';
const github = `https://api.github.com/repos/${source}`;

export function rejectDowngrade(current, requested) {
  const before = versionPattern.exec(current ?? '');
  const after = versionPattern.exec(requested ?? '');
  if (!before || !after) throw new Error('Production IMAGE_TAG must be a complete stable version X.Y.Z');
  for (let i = 1; i <= 3; i++) {
    if (BigInt(after[i]) < BigInt(before[i])) throw new Error('Refusing to deploy an older production version');
    if (BigInt(after[i]) > BigInt(before[i])) return;
  }
}

export async function deploy(env, request = fetch, wait = sleep) {
  const { GH_TOKEN, SOURCE_SHA, SOURCE_RUN_ID, SOURCE_TAG, PORTAINER_URL, PORTAINER_STACK_ID,
    PORTAINER_ENDPOINT_ID, PORTAINER_API_KEY, BACKEND_DIGEST, FRONTEND_DIGEST,
    GHCR_READ_USERNAME, GHCR_READ_TOKEN } = env;
  if (!GH_TOKEN || !/^[a-f0-9]{40}$/.test(SOURCE_SHA ?? '') ||
      !/^[1-9]\d*$/.test(SOURCE_RUN_ID ?? '') ||
      !/^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(SOURCE_TAG ?? '') ||
      !digestPattern.test(BACKEND_DIGEST ?? '') || !digestPattern.test(FRONTEND_DIGEST ?? '') ||
      !/^[1-9]\d*$/.test(PORTAINER_STACK_ID ?? '') ||
      !/^[1-9]\d*$/.test(PORTAINER_ENDPOINT_ID ?? '') || !PORTAINER_API_KEY) {
    throw new Error('Missing or invalid production deployment configuration');
  }
  const portainer = new URL(PORTAINER_URL);
  if (portainer.protocol !== 'https:' || portainer.username || portainer.password ||
      portainer.pathname !== '/' || portainer.search || portainer.hash) {
    throw new Error('PORTAINER_URL must be an HTTPS origin without credentials or path');
  }
  const headers = {
    Authorization: `Bearer ${GH_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const json = (url, options) => requestJson(request, url, options);
  const run = await json(`${github}/actions/runs/${SOURCE_RUN_ID}`, { headers });
  if (run.head_sha !== SOURCE_SHA || run.head_branch !== 'master' || run.event !== 'push' ||
      run.status !== 'completed' || run.conclusion !== 'success' ||
      run.path !== '.github/workflows/ci.yml' || run.repository?.full_name?.toLowerCase() !== source.toLowerCase()) {
    throw new Error('Source run must be a successful CI push to master at the promoted commit');
  }
  const jobs = await json(`${github}/actions/runs/${SOURCE_RUN_ID}/jobs?per_page=100`, { headers });
  for (const name of ['image', 'frontend-image']) {
    if (!jobs.jobs?.some(job => job.name === name && job.status === 'completed' && job.conclusion === 'success')) {
      throw new Error(`Required image job did not succeed: ${name}`);
    }
  }
  const tag = await json(`${github}/commits/${SOURCE_TAG}`, { headers });
  if (tag.sha !== SOURCE_SHA) throw new Error('Release tag no longer points to the built commit');

  const imageTag = SOURCE_TAG.slice(1);
  const digests = await Promise.all(releaseImages.map(image => releaseDigest(image, imageTag, {
    request, username: GHCR_READ_USERNAME, password: GHCR_READ_TOKEN,
  })));
  if (digests[0] !== BACKEND_DIGEST || digests[1] !== FRONTEND_DIGEST) {
    throw new Error('Production image tags do not match the verified manifest digests');
  }
  await updateStack({ origin: portainer.origin, stackId: PORTAINER_STACK_ID, endpointId: PORTAINER_ENDPOINT_ID,
    apiKey: PORTAINER_API_KEY, stackName: 'gestionale-prod', imageTag, request, wait, validateTag: rejectDowngrade,
    healthUrls: ['http://192.168.1.2:20206/q/health/ready', 'http://192.168.1.2:20202/healthz'] });
  console.log(`Production deployment healthy: ${imageTag}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  withPortainerTunnel(process.env, deploy).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
