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
    const prompt = await screen.findByRole('dialog', { name: 'Promemoria su WhatsApp' })
    await user.click(within(prompt).getByRole('button', { name: 'Non inviare' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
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
    const prompt = await screen.findByRole('dialog', { name: 'Promemoria su WhatsApp' })
    const send = within(prompt).getByRole('link', { name: 'Invia promemoria' })
    expect(new URL(send.getAttribute('href') ?? '').searchParams.get('text')).toBe(
      'Ciao Chiara, il tuo appuntamento di Personal training è stato spostato a martedì 8 gennaio alle 10:30. A presto!',
    )
    // Tapping the backdrop dismisses the alert.
    await user.click(document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]')!)
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Promemoria su WhatsApp' }),
      ).not.toBeInTheDocument()
    })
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
    expect(screen.queryByRole('dialog', { name: 'Promemoria su WhatsApp' })).toBeNull()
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
