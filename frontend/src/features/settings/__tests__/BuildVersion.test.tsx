import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderRoutes, signIn } from '@/test/utils'
import { SettingsPage } from '../SettingsPage'

vi.mock('@/lib/buildInfo', () => ({
  buildInfo: { kind: 'release', version: 'v3.12.26' },
}))

describe('release version', () => {
  it('shows the tag in the information section', () => {
    signIn()
    renderRoutes([{ path: '/impostazioni', element: <SettingsPage /> }], '/impostazioni')
    const section = screen.getByRole('region', { name: 'Informazioni' })
    expect(within(section).getByText('v3.12.26')).toBeInTheDocument()
  })
})
