import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getDb, mutateDb } from '@/mocks/db'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { captureRequests, renderAgenda } from './helpers'

afterEach(() => {
  server.events.removeAllListeners()
})

const { sessions } = seedIds

/**
 * The reminder tab appears only after the reschedule round-trip and the agenda
 * preferences load; on a loaded CI runner that can exceed the 1 s default.
 */
const PROMPT_TIMEOUT = 5_000

describe('RescheduleSheet', () => {
  it('POSTs the new start (and the duration) to /reschedule', async () => {
    const user = userEvent.setup()
    const requests = captureRequests()
    const { router } = renderAgenda(`/agenda?sposta=${sessions.chiaraPlanned}`, { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Sposta appuntamento' })
    expect(await within(dialog).findByTestId('current-start')).toHaveTextContent('18:00')
    expect(within(dialog).getByTestId('quick-choices')).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText('Data'), { target: { value: '2030-01-08' } })
    fireEvent.change(within(dialog).getByLabelText('Ora di inizio'), { target: { value: '10:30' } })
    await user.click(within(dialog).getByRole('button', { name: 'Sposta' }))
    expect(await screen.findByText('Appuntamento spostato')).toBeInTheDocument()
    const post = requests.find(
      (r) =>
        r.method === 'POST' &&
        r.path === `/api/agenda/sessions/${sessions.chiaraPlanned}/reschedule`,
    )
    await waitFor(() => {
      expect(post?.body).toEqual({ startDate: '2030-01-08T10:30:00', durationMinutes: 60 })
    })
    expect(getDb().sessions.find((s) => s.id === sessions.chiaraPlanned)?.startDate).toBe(
      '2030-01-08T10:30:00',
    )
    expect(router.state.location.search).not.toContain('2030-01-08')
    const prompt = await screen.findByRole(
      'region',
      { name: 'Promemoria su WhatsApp' },
      { timeout: PROMPT_TIMEOUT },
    )
    // Non-blocking: a side tab with the client's first name, no dialog and no close button.
    expect(screen.queryByRole('dialog', { name: 'Promemoria su WhatsApp' })).toBeNull()
    expect(
      within(prompt).getByRole('button', { name: 'Invia promemoria a Chiara' }),
    ).toBeInTheDocument()
    expect(within(prompt).queryByRole('button', { name: 'Non inviare' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Vai al giorno' }))
    expect(router.state.location.search).toContain('data=2030-01-08')
    expect(router.state.location.search).toContain('vista=giorno')
    expect(router.state.location.search).not.toContain('sposta')
    expect(await screen.findByText('Spostata alle 10:30')).toBeVisible()
  })

  it('offers the "moved" WhatsApp reminder (Impostazioni default: on)', async () => {
    mutateDb((db) => {
      const chiara = db.clients.find((c) => c.id === seedIds.clients.chiara)
      if (!chiara) throw new Error('seed')
      chiara.phone = '347 000 1122'
    })
    const user = userEvent.setup()
    renderAgenda(`/agenda?sposta=${sessions.chiaraPlanned}`, { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Sposta appuntamento' })
    await within(dialog).findByTestId('current-start')
    fireEvent.change(within(dialog).getByLabelText('Data'), { target: { value: '2030-01-08' } })
    fireEvent.change(within(dialog).getByLabelText('Ora di inizio'), { target: { value: '10:30' } })
    await user.click(within(dialog).getByRole('button', { name: 'Sposta' }))
    const prompt = await screen.findByRole(
      'region',
      { name: 'Promemoria su WhatsApp' },
      { timeout: PROMPT_TIMEOUT },
    )
    // Non-blocking: a side tab, no dialog over the agenda.
    expect(screen.queryByRole('dialog', { name: 'Promemoria su WhatsApp' })).toBeNull()
    // The tab names the client, then shrinks to the icon after 3 seconds.
    const tab = within(prompt).getByRole('button', { name: /^Invia promemoria a Chiara/ })
    const label = within(tab).getByTestId('reminder-tab-label')
    expect(label).toHaveTextContent(/^Invia promemoria a Chiara/)
    expect(label).not.toHaveClass('max-w-0')
    await waitFor(() => expect(label).toHaveClass('max-w-0'), { timeout: 4500 })
    // One client: the tab opens WhatsApp directly with the message, then goes away.
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    try {
      await user.click(tab)
      expect(screen.queryByRole('dialog')).toBeNull()
      const url = new URL(String(open.mock.calls[0]?.[0]))
      expect(url.searchParams.get('text')).toBe(
        'Ciao Chiara, il tuo appuntamento di Personal training è stato spostato a martedì 8 gennaio alle 10:30. A presto!',
      )
      await waitFor(() =>
        expect(screen.queryByRole('region', { name: 'Promemoria su WhatsApp' })).toBeNull(),
      )
    } finally {
      open.mockRestore()
    }
  }, 10_000)

  it('without a number the tab opens the client number screen, which stays open', async () => {
    mutateDb((db) => {
      const chiara = db.clients.find((c) => c.id === seedIds.clients.chiara)
      if (!chiara) throw new Error('seed')
      chiara.phone = ''
    })
    const user = userEvent.setup()
    renderAgenda(`/agenda?sposta=${sessions.chiaraPlanned}`, { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Sposta appuntamento' })
    await within(dialog).findByTestId('current-start')
    fireEvent.change(within(dialog).getByLabelText('Data'), { target: { value: '2030-01-08' } })
    await user.click(within(dialog).getByRole('button', { name: 'Sposta' }))
    const prompt = await screen.findByRole(
      'region',
      { name: 'Promemoria su WhatsApp' },
      { timeout: PROMPT_TIMEOUT },
    )
    await user.click(within(prompt).getByRole('button', { name: /^Invia promemoria a Chiara/ }))
    const numberScreen = await screen.findByRole('dialog', { name: 'Numero WhatsApp' })
    // The tab hides while the screen is open, without taking the screen away with it.
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Promemoria su WhatsApp' })).toBeNull(),
    )
    expect(numberScreen).toBeInTheDocument()
  })

  it('no reminder when "Promemoria su WhatsApp" is off in Impostazioni', async () => {
    mutateDb((db) => {
      for (const account of db.accounts) account.whatsappReminders = false
    })
    const user = userEvent.setup()
    renderAgenda(`/agenda?sposta=${sessions.chiaraPlanned}`, { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Sposta appuntamento' })
    await within(dialog).findByTestId('current-start')
    fireEvent.change(within(dialog).getByLabelText('Data'), { target: { value: '2030-01-08' } })
    await user.click(within(dialog).getByRole('button', { name: 'Sposta' }))
    expect(await screen.findByText('Appuntamento spostato')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByRole('region', { name: 'Promemoria su WhatsApp' })).toBeNull()
  })

  it('shows the 409 message of a PLANNED overlap and keeps the sheet open', async () => {
    const user = userEvent.setup()
    renderAgenda(`/agenda?sposta=${sessions.chiaraPlanned}`, { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Sposta appuntamento' })
    const martina = getDb().sessions.find((s) => s.id === sessions.martinaToday)
    if (!martina) throw new Error('seed')
    fireEvent.change(await within(dialog).findByLabelText('Data'), {
      target: { value: martina.startDate.slice(0, 10) },
    })
    fireEvent.change(within(dialog).getByLabelText('Ora di inizio'), { target: { value: '09:00' } })
    expect(within(dialog).getByTestId('editor-conflicts')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Sposta' }))
    expect(
      await within(dialog).findByText("Sovrapposizione con un'altra sessione pianificata."),
    ).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Sposta appuntamento' })).toBeInTheDocument()
  })

  it('a completed session cannot be moved', async () => {
    renderAgenda(`/agenda?sposta=${sessions.sofiaCompleted}`, { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Sposta appuntamento' })
    expect(
      await within(dialog).findByText(
        'Solo una sessione pianificata o provvisoria può essere spostata.',
      ),
    ).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Sposta' })).not.toBeInTheDocument()
  })
})
