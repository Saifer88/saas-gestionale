import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { captureRequests } from '@/features/agenda/__tests__/helpers'
import { getDb } from '@/mocks/db'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { renderCourses } from './helpers'

const PILATES_COURSE = seedIds.courses.pilates

describe('CourseEditor', () => {
  afterEach(() => {
    server.events.removeAllListeners()
  })

  it('locks the service while clients are enrolled and keeps the capacity ≥ the enrolled', async () => {
    const user = userEvent.setup()
    renderCourses(`/corsi/${PILATES_COURSE}?corso=edit`)
    const dialog = await screen.findByRole('dialog', { name: 'Modifica corso' })
    const service = await within(dialog).findByLabelText('Servizio')
    expect(service).toBeDisabled()
    expect(service).toHaveDisplayValue('Pilates')
    expect(
      within(dialog).getByText('Il servizio non si può cambiare finché ci sono iscritti.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('Almeno 2 posti: ci sono 2 iscritti.')).toBeInTheDocument()

    // Typing below the enrolled is clamped to them; "−" stops there.
    const capacity = within(dialog).getByLabelText('Posti')
    expect(capacity).toHaveValue('8')
    await user.clear(capacity)
    await user.type(capacity, '1{Enter}')
    expect(capacity).toHaveValue('2')
    expect(within(dialog).getByRole('button', { name: 'Riduci i posti' })).toBeDisabled()

    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(getDb().courses.find((course) => course.id === PILATES_COURSE)?.maxCapacity).toBe(2)
  })

  it('validates name and service, then creates the course with HH:mm:00 and opens it', async () => {
    const user = userEvent.setup()
    const requests = captureRequests()
    const { router } = renderCourses('/corsi?corso=new')
    const dialog = await screen.findByRole('dialog', { name: 'Nuovo corso' })
    await within(dialog).findByLabelText('Servizio')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    expect(await within(dialog).findByText('Inserisci il nome del corso.')).toBeInTheDocument()
    expect(within(dialog).getByText('Seleziona un servizio.')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Nome del corso')).toHaveFocus()

    const service = within(dialog).getByLabelText('Servizio')
    // Active services only.
    expect(
      within(service)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Seleziona un servizio', 'Personal training', 'Pilates'])
    await user.type(within(dialog).getByLabelText('Nome del corso'), 'Pilates del venerdì')
    await user.click(within(dialog).getByRole('radio', { name: 'Venerdì' }))
    fireEvent.change(within(dialog).getByLabelText('Ora di inizio'), {
      target: { value: '07:30' },
    })
    await user.selectOptions(service, 'Pilates')
    await user.click(within(dialog).getByRole('button', { name: 'Aumenta la durata' }))
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Pilates del venerdì' }),
    ).toBeInTheDocument()
    const created = getDb().courses.find((course) => course.name === 'Pilates del venerdì')
    expect(created).toBeDefined()
    expect(router.state.location.pathname).toBe(`/corsi/${created?.id ?? ''}`)
    const post = requests.find((r) => r.method === 'POST' && r.path === '/api/courses')
    expect(post?.body).toEqual({
      name: 'Pilates del venerdì',
      weekday: 5,
      startTime: '07:30:00',
      durationMinutes: 75,
      maxCapacity: 10,
      location: '',
      serviceId: seedIds.services.pilates,
      notes: '',
    })
    expect(screen.getAllByText('Venerdì · 07:30 · 75 min').length).toBeGreaterThan(0)
  })
})
