import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getDb } from '@/mocks/db'
import { seedIds } from '@/mocks/seed'
import { renderCourses } from './helpers'

const { courses, clients } = seedIds

describe('Corsi list and detail', () => {
  it('lists active courses with schedule, enrollments and service; inactive behind the switch', async () => {
    const user = userEvent.setup()
    const { router } = renderCourses('/corsi')
    const rows = await screen.findAllByTestId('course-row')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('Pilates di gruppo')
    expect(rows[0]).toHaveTextContent('Martedì · 19:00 · 60 min')
    expect(rows[0]).toHaveTextContent('Pilates')
    expect(await within(rows[0]!).findByText('2/8 iscritti')).toBeInTheDocument()

    await user.click(screen.getByRole('switch', { name: 'Mostra disattivati' }))
    expect(router.state.location.search).toBe('?inattivi=1')
    await waitFor(() => {
      expect(screen.getAllByTestId('course-row')).toHaveLength(2)
    })
    const postura = screen.getAllByTestId('course-row')[1]!
    expect(postura).toHaveTextContent('Postura in gruppo')
    expect(postura).toHaveTextContent('Disattivato')
    expect(postura).toHaveTextContent('Posturale · archiviato')
  })

  it('shows the course, its participants with their package and the next lessons', async () => {
    renderCourses(`/corsi/${courses.pilates}`)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Pilates di gruppo' }),
    ).toBeInTheDocument()
    const summary = screen.getByTestId('course-summary')
    expect(summary).toHaveTextContent('Sala grande')
    expect(summary).toHaveTextContent('2 iscritti su 8')
    const participants = screen.getByTestId('course-participants')
    expect(await within(participants).findByRole('link', { name: 'Giulia Esposito' })).toBeVisible()
    expect(within(participants).getAllByText(/^A tempo · fino al /)).toHaveLength(2)
    const lessons = await within(screen.getByTestId('course-upcoming')).findAllByTestId(
      'course-lesson',
    )
    expect(lessons.length).toBeGreaterThanOrEqual(4)
    expect(lessons[0]).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/agenda\?vista=giorno&data=/),
    )
  })

  it('removes a participant after the confirmation', async () => {
    const user = userEvent.setup()
    renderCourses(`/corsi/${courses.pilates}`)
    const participants = await screen.findByTestId('course-participants')
    const matteo = getDb().clients.find((client) => client.id === clients.matteo)
    const name = `${matteo?.firstName ?? ''} ${matteo?.lastName ?? ''}`
    await user.click(await within(participants).findByRole('button', { name: `Rimuovi ${name}` }))
    const confirm = await screen.findByRole('alertdialog', { name: `Rimuovere ${name} dal corso?` })
    await user.click(within(confirm).getByRole('button', { name: 'Rimuovi' }))
    expect(await screen.findByText(`${name} rimosso dal corso`)).toBeInTheDocument()
    await waitFor(() => {
      expect(within(participants).queryByRole('link', { name })).not.toBeInTheDocument()
    })
    expect(getDb().courseParticipants.find((p) => p.clientId === clients.matteo)?.active).toBe(
      false,
    )
  })

  it('deactivates with the confirmation (future lessons cancelled) and reactivates', async () => {
    const user = userEvent.setup()
    renderCourses(`/corsi/${courses.pilates}`)
    await user.click(await screen.findByRole('button', { name: 'Disattiva corso' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Disattivare il corso?' })
    expect(confirm).toHaveTextContent('Le lezioni programmate future verranno annullate.')
    await user.click(within(confirm).getByRole('button', { name: 'Disattiva' }))
    expect(await screen.findByText('Corso disattivato')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Riattiva corso' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Iscrivi cliente' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Genera lezioni' })).toBeDisabled()
    expect(
      getDb().sessions.some((s) => s.courseId === courses.pilates && s.status === 'PLANNED'),
    ).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Riattiva corso' }))
    await user.click(
      within(await screen.findByRole('alertdialog', { name: 'Riattivare il corso?' })).getByRole(
        'button',
        { name: 'Riattiva' },
      ),
    )
    expect(await screen.findByRole('button', { name: 'Disattiva corso' })).toBeInTheDocument()
  })
})
