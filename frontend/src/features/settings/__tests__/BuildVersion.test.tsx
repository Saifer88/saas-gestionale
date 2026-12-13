import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderRoutes, signIn } from '@/test/utils'
import { SettingsSectionPage } from '../SettingsPage'
import type { getBuildInfo } from '@/lib/buildInfo'

const metadata = vi.hoisted((): { buildInfo: ReturnType<typeof getBuildInfo> } => ({
  buildInfo: { kind: 'unknown' },
}))
vi.mock('@/lib/buildInfo', () => metadata)

describe('installed build version', () => {
  it.each([
    [{ kind: 'release', version: 'v0.1.2' }, 'v0.1.2'],
    [{ kind: 'dev', commit: '41d91ef' }, 'Dev · 41d91ef'],
    [{ kind: 'unknown' }, `${__APP_VERSION__} (versione del pacchetto)`],
  ] as const)('shows the version of the %o build', (info, expected) => {
    metadata.buildInfo = info
    signIn()
    renderRoutes(
      [{ path: '/impostazioni/:section', element: <SettingsSectionPage /> }],
      '/impostazioni/informazioni',
    )
    const section = screen.getByRole('region', { name: 'Informazioni' })
    expect(within(section).getByText(expected)).toBeInTheDocument()
  })
})
