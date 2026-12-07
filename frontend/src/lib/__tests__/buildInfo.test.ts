import { describe, expect, it } from 'vitest'
import { getBuildInfo, getDeployedBuildInfo } from '../buildInfo'

describe('build metadata', () => {
  it('identifies the commit of a dev image', () => {
    expect(getBuildInfo('master', 'a123456789012345678901234567890123456789')).toEqual({
      kind: 'dev',
      commit: 'a123456',
    })
  })

  it('uses the exact release tag rather than the package version', () => {
    expect(getBuildInfo('v3.12.26', 'a123456789012345678901234567890123456789')).toEqual({
      kind: 'release',
      version: 'v3.12.26',
    })
  })

  it('does not label missing or invalid metadata as a deployment', () => {
    expect(getBuildInfo('master', 'bad')).toEqual({ kind: 'unknown' })
    expect(getBuildInfo('v1.2.3-rc.1', undefined)).toEqual({ kind: 'unknown' })
    expect(getBuildInfo(undefined, undefined)).toEqual({ kind: 'unknown' })
  })

  it('shows a promoted image as a release in prod and as a dev build in dev', () => {
    const sha = 'a123456789012345678901234567890123456789'
    expect(getDeployedBuildInfo('3.12.26', undefined, sha)).toEqual({
      kind: 'release',
      version: 'v3.12.26',
    })
    expect(getDeployedBuildInfo('sha-a123456', undefined, sha)).toEqual({
      kind: 'dev',
      commit: 'a123456',
    })
    expect(getDeployedBuildInfo('run-47801959001-1', undefined, sha)).toEqual({
      kind: 'dev',
      commit: 'a123456',
    })
  })
})
