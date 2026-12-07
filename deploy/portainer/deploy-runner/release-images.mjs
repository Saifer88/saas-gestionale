export const releaseImages = ['saas-gestionale', 'saas-gestionale-frontend'];
export const digestPattern = /^sha256:[a-f0-9]{64}$/;
export const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export async function releaseDigest(image, version, { request = fetch, username, password } = {}) {
  if (!releaseImages.includes(image) || !versionPattern.test(version) ||
      Boolean(username) !== Boolean(password)) {
    throw new Error('Invalid GHCR release lookup configuration');
  }
  const repository = `saifer88/${image}`;
  const tokenUrl = new URL('https://ghcr.io/token');
  tokenUrl.searchParams.set('service', 'ghcr.io');
  tokenUrl.searchParams.set('scope', `repository:${repository}:pull`);
  const tokenHeaders = username
    ? { Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}` }
    : {};
  const auth = await request(tokenUrl.toString(), { headers: tokenHeaders, redirect: 'error' });
  if (!auth.ok) throw new Error(`GHCR authentication for ${image} failed: ${auth.status}`);
  const { token } = await auth.json();
  if (!token) throw new Error(`GHCR did not return a token for ${image}`);
  const response = await request(`https://ghcr.io/v2/${repository}/manifests/${version}`, {
    method: 'HEAD',
    redirect: 'error',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: ['application/vnd.oci.image.manifest.v1+json', 'application/vnd.oci.image.index.v1+json',
        'application/vnd.docker.distribution.manifest.v2+json',
        'application/vnd.docker.distribution.manifest.list.v2+json'].join(', '),
    },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GHCR lookup for ${image}:${version} failed: ${response.status}`);
  const digest = response.headers.get('docker-content-digest');
  if (!digestPattern.test(digest ?? '')) throw new Error(`Missing manifest digest for ${image}:${version}`);
  return digest;
}
