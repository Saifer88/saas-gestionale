import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getDb } from '@/mocks/db'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { captureRequests, renderAgenda } from './helpers'

afterEach(() => {
  server.events.removeAllListeners()
})

const posts = (requests: ReturnType<typeof captureRequests>) =>
  requests.filter((r) => r.method === 'POST' && r.path === '/api/agenda/unavailabilities')

describe('UnavailabilityEditor', () => {
  it('all-day: first day 00:00 → day after the last 00:00, allDay true', async () => {
    const user = userEvent.setup()
    const requests = captureRequests()
    renderAgenda('/agenda?data=2025-03-12&indisponibilita=new', { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Nuova indisponibilità' })
    await user.type(within(dialog).getByLabelText('Motivo'), 'Ferie di primavera')
    await user.click(within(dialog).getByRole('switch', { name: 'Tutto il giorno' }))
    expect(within(dialog).getByLabelText('Dal')).toHaveValue('2025-03-12')
    fireEvent.change(within(dialog).getByLabelText('Al (compreso)'), {
      target: { value: '2025-03-14' },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Nuova indisponibilità' }),
      ).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(posts(requests)[0]?.body).toEqual({
        reason: 'Ferie di primavera',
        notes: '',
        startDate: '2025-03-12T00:00:00',
        endDate: '2025-03-15T00:00:00',
        allDay: true,
      })
    })
  })

  it('timed: the end must follow the start (backend message), nothing sent', async () => {
    const user = userEvent.setup()
    const requests = captureRequests()
    renderAgenda('/agenda?data=2025-03-12&indisponibilita=new', { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Nuova indisponibilità' })
    expect(within(dialog).getByLabelText('Ora di inizio')).toHaveValue('09:00')
    fireEvent.change(within(dialog).getByLabelText('Ora di fine'), { target: { value: '08:30' } })
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    expect(
      await within(dialog).findByText("La fine deve essere successiva all'inizio."),
    ).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Ora di fine')).toHaveAttribute('aria-invalid', 'true')
    expect(posts(requests)).toHaveLength(0)

    fireEvent.change(within(dialog).getByLabelText('Ora di fine'), { target: { value: '11:30' } })
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitFor(() => {
      expect(posts(requests)[0]?.body).toMatchObject({
        startDate: '2025-03-12T09:00:00',
        endDate: '2025-03-12T11:30:00',
        allDay: false,
      })
    })
  })

  it('edits an existing block and deletes it after confirmation', async () => {
    const user = userEvent.setup()
    const id = seedIds.unavailabilities.medical
    renderAgenda(`/agenda?indisponibilita=${id}`, { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Modifica indisponibilità' })
    expect(await within(dialog).findByLabelText('Motivo')).toHaveValue('Visita medica')
    expect(within(dialog).getByLabelText('Ora di inizio')).toHaveValue('14:00')
    await user.click(within(dialog).getByRole('button', { name: 'Elimina indisponibilità' }))
    const confirm = await screen.findByRole('alertdialog', { name: "Eliminare l'indisponibilità?" })
    await user.click(within(confirm).getByRole('button', { name: 'Elimina' }))
    expect(await screen.findByText('Indisponibilità eliminata')).toBeInTheDocument()
    expect(getDb().unavailabilities.some((u) => u.id === id)).toBe(false)
  })

  it('all-day block reads back its inclusive last day', async () => {
    renderAgenda(`/agenda?indisponibilita=${seedIds.unavailabilities.holidays}`, { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Modifica indisponibilità' })
    expect(await within(dialog).findByRole('switch', { name: 'Tutto il giorno' })).toBeChecked()
    expect(within(dialog).getByLabelText('Dal')).toHaveValue(
      within(dialog).getByLabelText('Al (compreso)').getAttribute('value'),
    )
  })
})
