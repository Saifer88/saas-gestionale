import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { sessionAccountId } from '@/auth/session'
import { getDb } from '@/mocks/db'
import { renderRoutes, signIn } from '@/test/utils'
import { SettingsSectionPage } from '../SettingsPage'

describe('Impostazioni · Agenda', () => {
  it('"Promemoria su WhatsApp" is on by default and saved for the account', async () => {
    const user = userEvent.setup()
    const accountId = sessionAccountId(signIn())
    renderRoutes(
      [{ path: '/impostazioni/:section', element: <SettingsSectionPage /> }],
      '/impostazioni/agenda',
    )
    const toggle = await screen.findByRole('switch', { name: 'Promemoria su WhatsApp' })
    expect(toggle).toBeChecked()
    await user.click(toggle)
    await waitFor(() => {
      expect(getDb().accounts.find((a) => a.id === accountId)?.whatsappReminders).toBe(false)
    })
    // The other preference is sent unchanged.
    expect(getDb().accounts.find((a) => a.id === accountId)?.agendaShowWeekends).toBe(false)
  })
})
