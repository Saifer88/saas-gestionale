export function getBuildInfo(ref: string | undefined, sha: string | undefined) {
  if (ref === 'master' && sha && /^[a-f0-9]{40}$/i.test(sha)) {
    return { kind: 'dev' as const, commit: sha.slice(0, 7) }
  }
  if (ref && /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(ref)) {
    return { kind: 'release' as const, version: ref }
  }
  return { kind: 'unknown' as const }
}

declare global {
  interface Window {
    __APP_IMAGE_TAG__?: string
  }
}

export function getDeployedBuildInfo(
  tag: string | undefined,
  ref: string | undefined,
  sha: string | undefined,
) {
  if (!tag) return getBuildInfo(ref, sha)
  if (tag === 'master' || /^(?:sha-[0-9a-f]{7}|run-[1-9]\d*-[1-9]\d*)$/.test(tag))
    return getBuildInfo('master', sha)
  return getBuildInfo(`v${tag}`, sha)
}

export const buildInfo = getDeployedBuildInfo(
  window.__APP_IMAGE_TAG__,
  import.meta.env.VITE_BUILD_REF,
  import.meta.env.VITE_BUILD_SHA,
)

if (buildInfo.kind === 'dev') {
  document
    .querySelector('meta[name="apple-mobile-web-app-title"]')
    ?.setAttribute('content', 'Gestionale Dev')
}
