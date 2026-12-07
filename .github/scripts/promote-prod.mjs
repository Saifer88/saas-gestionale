import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { digestPattern, releaseDigest, releaseImages, versionPattern } from '../../deploy/portainer/deploy-runner/release-images.mjs';

const { VERSION, SOURCE_RUN_ID, SOURCE_RUN_ATTEMPT, SOURCE_SHA, GH_TOKEN,
  GITHUB_ACTOR, GITHUB_REPOSITORY, GITHUB_OUTPUT } = process.env;
const repo = 'Saifer88/saas-gestionale';

function gh(...args) {
  return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

async function gitTag(tag) {
  const response = await fetch(`https://api.github.com/repos/${repo}/git/ref/tags/${tag}`, {
    headers: { Authorization: `Bearer ${GH_TOKEN}`, Accept: 'application/vnd.github+json' },
    redirect: 'error',
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Cannot verify Git tag ${tag}: ${response.status}`);
  return JSON.parse(gh('api', `repos/${repo}/commits/${tag}`)).sha;
}

async function promote() {
  if (GITHUB_REPOSITORY?.toLowerCase() !== repo.toLowerCase() ||
      !versionPattern.test(VERSION ?? '') || !/^[1-9]\d*$/.test(SOURCE_RUN_ID ?? '')) {
    throw new Error('Specify a stable version X.Y.Z and a numeric master CI run ID');
  }
  const run = JSON.parse(gh('api', `repos/${repo}/actions/runs/${SOURCE_RUN_ID}`));
  if (run.path !== '.github/workflows/ci.yml' || run.head_branch !== 'master' || run.event !== 'push' ||
      run.status !== 'completed' || run.conclusion !== 'success' || !/^[a-f0-9]{40}$/.test(run.head_sha ?? '') ||
      String(run.run_attempt) !== SOURCE_RUN_ATTEMPT || run.head_sha !== SOURCE_SHA) {
    throw new Error('Source must match the approved successful CI push to master');
  }
  const sha = run.head_sha;
  const tag = `v${VERSION}`;
  const existingTag = await gitTag(tag);
  if (existingTag !== null && existingTag !== sha) throw new Error(`Git tag ${tag} belongs to another commit`);

  const digests = ['backend', 'frontend'].map(kind => {
    gh('run', 'download', SOURCE_RUN_ID, '--repo', repo, '--name', `${kind}-digest-${run.run_attempt}`, '--dir', 'digests');
    const digest = readFileSync(`digests/${kind}.digest`, 'utf8').trim();
    if (!digestPattern.test(digest)) throw new Error(`Invalid ${kind} digest in source CI artifact`);
    return digest;
  });
  const auth = { username: GITHUB_ACTOR, password: GH_TOKEN };
  const existing = await Promise.all(releaseImages.map(image => releaseDigest(image, VERSION, auth)));
  for (const [index, image] of releaseImages.entries()) {
    if (existing[index] !== null && existing[index] !== digests[index]) {
      throw new Error(`Refusing to overwrite ${image}:${VERSION}`);
    }
  }
  for (const [index, image] of releaseImages.entries()) {
    if (existing[index] === null) {
      const ref = `ghcr.io/saifer88/${image}`;
      execFileSync('docker', ['buildx', 'imagetools', 'create', '--prefer-index=false',
        '-t', `${ref}:${VERSION}`, `${ref}@${digests[index]}`], { stdio: 'inherit' });
    }
    if (await releaseDigest(image, VERSION, auth) !== digests[index]) {
      throw new Error(`Published digest does not match the verified ${image} manifest`);
    }
  }
  if (existingTag === null) {
    gh('api', '--method', 'POST', `repos/${repo}/git/refs`, '-f', `ref=refs/tags/${tag}`, '-f', `sha=${sha}`);
  }
  appendFileSync(GITHUB_OUTPUT, `sha=${sha}\ntag=${tag}\nbackend_digest=${digests[0]}\nfrontend_digest=${digests[1]}\n`);
  console.log(`Promoted ${tag} from ${sha}: ${digests.join(', ')}`);
}

promote().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
