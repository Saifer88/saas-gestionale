export function getBuildInfo(ref: string | undefined, sha: string | undefined) {
  if (ref === 'master' && sha && /^[a-f0-9]{40}$/i.test(sha)) {
    return { kind: 'dev' as const, commit: sha.slice(0, 7) }
  }
  if (ref && /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(ref)) {
    return { kind: 'release' as const, version: ref }
  }
  return { kind: 'unknown' as const }
}

export const buildInfo = getBuildInfo(import.meta.env.VITE_BUILD_REF, import.meta.env.VITE_BUILD_SHA)
