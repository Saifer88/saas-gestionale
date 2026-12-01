import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { captureRequests } from '@/features/agenda/__tests__/helpers'
import { addDays, formatLocalDateTime, startOfDayLocal, toLocalDate } from '@/lib/dates'
import { getDb, mutateDb } from '@/mocks/db'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { addEmptyCourse, renderCourses } from './helpers'

/** `day` at `hour:minute` as a LocalDateTime. */
function at(day: Date, hour: number, minute = 0): string {
  return formatLocalDateTime(
    new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute),
  )
}

async function openGenerate(courseId: string) {
  renderCourses(`/corsi/${courseId}?genera=1`)
  const dialog = await screen.findByRole('dialog', { name: 'Genera lezioni' })
  await within(dialog).findByLabelText('Dal')
  return dialog
}

describe('GenerateOccurrencesSheet', () => {
  afterEach(() => {
    server.events.removeAllListeners()
  })

  it('defaults to today → 4 weeks and checks the 26-week limit before the request', async () => {
    const user = userEvent.setup()
    const requests = captureRequests()
    const dialog = await openGenerate(addEmptyCourse())
    const today = startOfDayLocal(new Date())
    expect(within(dialog).getByLabelText('Dal')).toHaveValue(toLocalDate(today))
    expect(within(dialog).getByLabelText('Al')).toHaveValue(toLocalDate(addDays(today, 28)))
    fireEvent.change(within(dialog).getByLabelText('Al'), {
      target: { value: toLocalDate(addDays(today, 200)) },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Genera' }))
    expect(await within(dialog).findByText('Intervallo massimo 26 settimane.')).toBeInTheDocument()
    expect(requests.some((r) => r.method === 'POST' && r.path.endsWith('/occurrences'))).toBe(false)
  })

  it('lists the lessons created and the dates skipped with their reason', async () => {
    const user = userEvent.setup()
    const first = addDays(startOfDayLocal(new Date()), 7)
    const weekday = ((first.getDay() + 6) % 7) + 1
    const courseId = addEmptyCourse({ weekday, startTime: '07:00:00' })
    mutateDb((db) => {
      // Week 1: unavailable. Week 2: a PLANNED appointment at 07:30. Week 3: already generated.
      db.unavailabilities.push({
        id: 'b10c0000-0000-4000-8000-0000000000aa',
        startDate: at(first, 6),
        endDate: at(first, 8),
        reason: 'Corso di aggiornamento',
        allDay: false,
        notes: '',
      })
      db.sessions.push(
        {
          id: '5e550000-0000-4000-8000-0000000000aa',
          startDate: at(addDays(first, 7), 7, 30),
          durationMinutes: 30,
          serviceId: seedIds.services.personal,
          courseId: null,
          notes: '',
          status: 'PLANNED',
          invoiceDate: null,
        },
        {
          id: '5e550000-0000-4000-8000-0000000000ab',
          startDate: at(addDays(first, 14), 7),
          durationMinutes: 60,
          serviceId: seedIds.services.pilates,
          courseId,
          notes: '',
          status: 'PLANNED',
          invoiceDate: null,
        },
      )
    })
    const dialog = await openGenerate(courseId)
    fireEvent.change(within(dialog).getByLabelText('Dal'), {
      target: { value: toLocalDate(first) },
    })
    fireEvent.change(within(dialog).getByLabelText('Al'), {
      target: { value: toLocalDate(addDays(first, 21)) },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Genera' }))

    const result = await within(dialog).findByTestId('generation-result')
    expect(within(result).getByText('1 lezione creata')).toBeInTheDocument()
    const skipped = within(result)
      .getAllByTestId('skipped-occurrence')
      .map((row) => row.textContent)
    expect(skipped).toHaveLength(3)
    expect(skipped[0]).toMatch(/07:00Non disponibile$/)
    expect(skipped[1]).toMatch(/07:00Sovrapposizione$/)
    expect(skipped[2]).toMatch(/07:00Già presente$/)
    expect(getDb().sessions.filter((session) => session.courseId === courseId)).toHaveLength(2)
    expect(within(dialog).getByRole('button', { name: 'Fatto' })).toBeInTheDocument()

    // The new lesson shows under "Prossime lezioni", linked to the agenda day.
    await user.click(within(dialog).getByRole('button', { name: 'Fatto' }))
    const upcoming = await screen.findByTestId('course-upcoming')
    const links = await within(upcoming).findAllByTestId('course-lesson')
    expect(links).toHaveLength(2)
    expect(links[1]).toHaveAttribute(
      'href',
      expect.stringContaining(`/agenda?vista=giorno&data=${toLocalDate(addDays(first, 21))}`),
    )
  })
})
