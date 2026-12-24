import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { routes } from '@/app/router'
import { useNow } from '@/features/agenda/useNow'
import { addDays, toLocalDate } from '@/lib/dates'
import { getDb, mutateDb } from '@/mocks/db'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { renderRoutes, signIn } from '@/test/utils'

vi.mock('@/features/agenda/useNow', () => ({
  useNow: vi.fn(() => new Date(new Date().setHours(9, 15, 0, 0))),
}))

function openToday() {
  signIn()
  window.scrollTo = () => undefined
  return renderRoutes(routes, '/panoramica/oggi')
}

function cancelTodayCourseOccurrences() {
  const today = toLocalDate(new Date())
  mutateDb((db) => {
    for (const session of db.sessions) {
      if (session.courseId && session.startDate.startsWith(today)) session.status = 'CANCELLED'
    }
  })
}

beforeEach(() => {
  server.use(
    http.get('https://api.open-meteo.com/v1/forecast', () =>
      HttpResponse.json({
        daily_units: { temperature_2m_mean: '°C' },
        daily: {
          time: [new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date())],
          temperature_2m_mean: [12.4],
          weather_code: [63],
        },
      }),
    ),
  )
})

it('links directly to provisional and blocked sessions, including earlier ones today', async () => {
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(19, 0, 0, 0)))
  openToday()
  const issues = within(await screen.findByRole('region', { name: 'Da sistemare' }))
  const link = await issues.findByRole('link', { name: /Andrea Bruno.*residue/ })
  expect(link.getAttribute('href')).toContain(`data=${toLocalDate(new Date())}`)
  const provisional = issues.getByRole('link', {
    name: /11:00.*Lorenzo Ricci.*Lezione terminata da chiudere/,
  })
  expect(provisional.getAttribute('href')).toContain(
    `sessione=${seedIds.sessions.lorenzoProvisional}`,
  )
  expect(screen.queryByRole('region', { name: 'Prossima seduta' })).toBeNull()
})

it('puts a lone "Completa" on its own row, with Assente and Annulla below', async () => {
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(19, 0, 0, 0)))
  openToday()
  const issues = within(await screen.findByRole('region', { name: 'Da sistemare' }))
  const row = (await issues.findByRole('link', { name: /09:00.*Martina Rossi/ })).closest('li')!
  const complete = within(row).getByRole('button', { name: 'Completa' })
  expect(complete.parentElement).toHaveClass('grid-cols-2')
  expect(complete).toHaveClass('col-span-full', 'sm:col-span-1')
  // Same green as "Pagata".
  expect(complete).toHaveAttribute('data-variant', 'default')
  expect(complete).toHaveClass('bg-success')
  expect(within(row).getByRole('button', { name: 'Assente' })).not.toHaveClass('col-span-full')
  expect(within(row).getByRole('button', { name: 'Annulla' })).not.toHaveClass('col-span-full')
})

it.each([
  ['Pagata', 'COMPLETED', false, true],
  ['Non pagata', 'COMPLETED', true, false],
  ['Assente', 'NO_SHOW', false, false],
  ['Annulla', 'CANCELLED', false, false],
] as const)(
  "shows yesterday's session by default and applies %s without a confirmation dialog",
  async (action, status, initialPaid, expectedPaid) => {
    const user = userEvent.setup()
    const date = toLocalDate(addDays(new Date(), -1))
    const id = seedIds.sessions.conflictPlanned
    mutateDb((db) => {
      const session = db.sessions.find((s) => s.id === id)!
      session.startDate = `${date}T10:30:00`
      session.status = 'PROVISIONAL'
      const participant = db.participants.find((p) => p.sessionId === id)!
      participant.paid = initialPaid
      participant.black = true
    })
    openToday()
    const issues = within(await screen.findByRole('region', { name: 'Da sistemare' }))
    const link = await issues.findByRole('link', { name: /10:30.*Lorenzo Ricci/ })
    expect(link.getAttribute('href')).toContain(`data=${date}`)
    expect(within(link).getByText('Ieri')).toBeVisible()
    expect(within(link).getByText('Lorenzo Ricci')).toHaveClass('text-base', 'font-semibold')
    const row = link.closest('li')!
    expect(within(row).queryByRole('button', { name: /^Completa$/ })).not.toBeInTheDocument()
    const actionButton = within(row).getByRole('button', { name: action })
    if (action === 'Pagata' || action === 'Non pagata') {
      const completionGroup = within(row).getByRole('group', { name: 'Completata' })
      expect(completionGroup).toContainElement(actionButton)
      expect(completionGroup).toHaveClass('col-span-2')
      expect(within(completionGroup).getByText(/50\s*€/)).toBeVisible()
      expect(within(completionGroup).getByText('Nero')).toBeVisible()
      expect(completionGroup).toHaveClass('border')
      expect(issues.queryByText('Le opzioni di pagamento completano la lezione.')).toBeNull()
      expect(actionButton).toHaveClass('whitespace-nowrap')
      if (action === 'Pagata') {
        expect(actionButton).toHaveAttribute('data-variant', 'default')
        expect(actionButton).toHaveClass('bg-success')
      }
    }
    await user.click(actionButton)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await waitFor(() => expect(row).not.toBeInTheDocument())
    expect(getDb().sessions.find((s) => s.id === id)?.status).toBe(status)
    expect(getDb().participants.find((p) => p.sessionId === id)?.paid).toBe(expectedPaid)
  },
)

it('keeps older open lessons behind "Mostra altro", out of the Oggi counter', async () => {
  const user = userEvent.setup()
  const id = seedIds.sessions.conflictPlanned
  const older = addDays(new Date(), -5)
  mutateDb((db) => {
    const session = db.sessions.find((s) => s.id === id)!
    session.startDate = `${toLocalDate(older)}T10:30:00`
    session.status = 'PROVISIONAL'
  })
  openToday()
  const issues = within(await screen.findByRole('region', { name: 'Da sistemare' }))
  expect(issues.queryByRole('link', { name: /10:30.*Lorenzo Ricci/ })).not.toBeInTheDocument()
  const count = issues.getAllByRole('listitem').filter((item) => !item.closest('#earlier-issues')).length
  for (const link of screen.getAllByRole('link', { name: 'Oggi', hidden: true })) {
    expect(link.getAttribute('aria-description')).toMatch(new RegExp(`^${count} `))
  }
  expect(issues.getByTestId('today-attention-count')).toHaveTextContent(
    screen
      .getAllByRole('link', { name: 'Oggi', hidden: true })[0]
      ?.getAttribute('aria-description')
      ?.match(/^\d+/)?.[0] ?? '',
  )
  await user.click(issues.getByRole('button', { name: /Mostra altro \(1\)/ }))
  const link = await issues.findByRole('link', { name: /10:30.*Lorenzo Ricci/ })
  const pad = (n: number) => String(n).padStart(2, '0')
  expect(link).toHaveTextContent(`${pad(older.getDate())}/${pad(older.getMonth() + 1)}`)
})
it('offers group settlement only for direct payers and no payment choices for a package lesson', async () => {
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(19, 0, 0, 0)))
  const user = userEvent.setup()
  openToday()
  const issues = within(await screen.findByRole('region', { name: 'Da sistemare' }))
  const groupLink = await issues.findByRole('link', { name: /17:00.*Giulia Esposito/ })
  expect(groupLink).toHaveTextContent('Matteo Conti')
  expect(groupLink).toHaveTextContent('Elena De Luca')
  expect(groupLink).not.toHaveTextContent(/Pilates|3 partecipanti/i)
  const group = within(groupLink.closest('li')!)
  const individual = within(
    (await issues.findByRole('link', { name: /09:00.*Martina Rossi/ })).closest('li')!,
  )
  expect(individual.queryByRole('button', { name: /pagata/i })).not.toBeInTheDocument()
  const noShow = group.getByRole('button', { name: 'Assente' })
  const cancel = group.getByRole('button', { name: 'Annulla' })
  expect(noShow.compareDocumentPosition(cancel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(cancel).toHaveAttribute('data-variant', 'outline')
  expect(group.getByRole('link', { name: 'Vai a scheda' }).getAttribute('href')).toContain(
    seedIds.sessions.groupToday,
  )
  const readGroup = () =>
    getDb().participants.filter((p) => p.sessionId === seedIds.sessions.groupToday)
  const covered = readGroup().filter((p) => p.packageId)
  const settleGroup = group.getByRole('button', { name: 'Pagata da tutti' })
  expect(settleGroup).toHaveAttribute('data-variant', 'default')
  expect(settleGroup).toHaveClass('bg-success', 'col-span-3')
  await user.click(settleGroup)
  await waitFor(() =>
    expect(getDb().sessions.find((s) => s.id === seedIds.sessions.groupToday)?.status).toBe(
      'COMPLETED',
    ),
  )
  expect(readGroup().filter((p) => p.packageId)).toEqual(covered)
  expect(readGroup().find((p) => !p.packageId)?.paid).toBe(true)
})

it('keeps ongoing and upcoming sessions in the list while highlighting only the next start', async () => {
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(9, 15, 0, 0)))
  openToday()
  const attention = await screen.findByRole('region', { name: 'Da sistemare' })
  const restRegion = await screen.findByRole('region', { name: 'Resto della giornata' })
  expect(
    attention.compareDocumentPosition(restRegion) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Prossima seduta' })).not.toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Seduta in corso' })).not.toBeInTheDocument()
  const rest = within(restRegion)
  const ongoing = rest.getByRole('link', { name: /09:00.*Martina Rossi.*In corso/ })
  expect(ongoing).toBeVisible()
  // The client leads the row; the service is secondary.
  expect(within(ongoing).getByText('Martina Rossi')).toHaveClass('font-semibold')
  expect(within(ongoing).getByText('Personal training')).toHaveClass('text-muted-foreground')
  const next = rest.getByRole('link', { name: /11:00.*Lorenzo Ricci.*Prossima seduta/ })
  expect(next).toBeVisible()
  expect(next).toHaveAttribute('href', expect.stringContaining(seedIds.sessions.lorenzoProvisional))
  expect(
    await screen.findByRole('button', { name: /Bari: media prevista 12 °C, pioggia/ }),
  ).toBeVisible()
})

it('shows a completed-day state when no appointments remain', async () => {
  const today = toLocalDate(new Date())
  mutateDb((db) => {
    for (const session of db.sessions) {
      if (session.startDate.startsWith(today)) session.status = 'CANCELLED'
    }
  })
  openToday()
  const restRegion = await screen.findByRole('region', { name: 'Resto della giornata' })
  const rest = within(restRegion)
  expect(await rest.findByRole('status')).toHaveTextContent('Hai completato tutto per oggi.')
  expect(restRegion.querySelector('svg.lucide-trophy')).toBeInTheDocument()
})

it('lists the last appointment even when it is also the next session', async () => {
  cancelTodayCourseOccurrences()
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(16, 59, 0, 0)))
  openToday()
  const rest = within(await screen.findByRole('region', { name: 'Resto della giornata' }))
  expect(await rest.findByRole('link', { name: /17:00.*3 partecipanti/ })).toHaveAttribute(
    'href',
    expect.stringContaining(seedIds.sessions.groupToday),
  )
  expect(rest.getAllByRole('listitem')).toHaveLength(1)
})

it('keeps "Da sistemare" when package checks are unavailable', async () => {
  server.use(http.get('*/api/packages', () => new HttpResponse(null, { status: 503 })))
  openToday()
  const attention = await screen.findByRole('region', { name: 'Da sistemare' })
  expect(await within(attention).findByText('Impossibile verificare i pacchetti.')).toBeVisible()
})

it('hides "Da sistemare" when there is nothing to fix', async () => {
  mutateDb((db) => {
    for (const session of db.sessions) {
      if (session.status === 'PLANNED' || session.status === 'PROVISIONAL') {
        session.status = 'CANCELLED'
      }
    }
  })
  openToday()
  expect(await screen.findByRole('region', { name: 'Resto della giornata' })).toBeVisible()
  await waitFor(() =>
    expect(screen.queryByRole('region', { name: 'Da sistemare' })).not.toBeInTheDocument(),
  )
})

it('hides the next-booking card when nobody needs rebooking', async () => {
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(7, 0, 0, 0)))
  openToday()
  await screen.findByRole('region', { name: 'Da sistemare' })
  expect(screen.queryByRole('region', { name: 'Prossimo appuntamento per' })).toBeNull()
})

it('excludes a second booking later today but not the lesson currently underway', async () => {
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(11, 15, 0, 0)))
  mutateDb((db) => {
    const later = db.sessions.find((s) => s.id === seedIds.sessions.martinaNextWeek)!
    later.startDate = `${toLocalDate(new Date())}T18:00:00`
    later.status = 'PROVISIONAL'
  })
  openToday()
  const people = within(await screen.findByRole('region', { name: 'Prossimo appuntamento per' }))
  expect(await people.findByRole('button', { name: 'Lorenzo Ricci' })).toBeVisible()
  expect(people.queryByRole('button', { name: 'Martina Rossi' })).not.toBeInTheDocument()
})

it('offers weekends when enabled and lets the user choose another day if it is full', async () => {
  mutateDb((db) => {
    db.sessions.find((s) => s.id === seedIds.sessions.martinaNextWeek)!.status = 'CANCELLED'
  })
  const user = userEvent.setup()
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(9, 15, 0, 0)))
  server.use(
    http.get('*/api/agenda/preferences', () => HttpResponse.json({ showWeekends: true })),
    http.get('*/api/agenda/free-slots', () => HttpResponse.json([])),
  )
  openToday()
  const nextBooking = await screen.findByRole('region', { name: 'Prossimo appuntamento per' })
  const attention = await screen.findByRole('region', { name: 'Da sistemare' })
  expect(
    nextBooking.compareDocumentPosition(attention) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
  const people = within(nextBooking)
  await user.click(await people.findByRole('button', { name: 'Martina Rossi' }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Scegli i giorni' }))
  // Two weeks: every weekday appears twice.
  expect(await sheet.findAllByRole('button', { name: /^\d+ domenica$/ })).toHaveLength(2)
  expect(sheet.getAllByRole('button', { name: /^\d+ lunedì$/ })).toHaveLength(2)
  expect(sheet.getByRole('button', { name: 'Conferma' })).toBeDisabled()
  await user.click(sheet.getAllByRole('button', { name: /^\d+ sabato$/ })[0]!)
  await user.click(sheet.getByRole('button', { name: 'Conferma' }))
  expect(await sheet.findByText(/Nessun orario libero/)).toBeVisible()
  expect(sheet.queryByRole('link')).not.toBeInTheDocument()
  await user.click(sheet.getByRole('button', { name: 'Cambia giorni' }))
  expect(await sheet.findByRole('button', { name: /^\d+ sabato$/, pressed: true })).toHaveFocus()
})

it('picks a time for each selected day, edits one in the review and saves them all', async () => {
  mutateDb((db) => {
    db.sessions.find((s) => s.id === seedIds.sessions.martinaNextWeek)!.status = 'CANCELLED'
  })
  const user = userEvent.setup()
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(9, 15, 0, 0)))
  server.use(
    http.get('*/api/agenda/preferences', () => HttpResponse.json({ showWeekends: true })),
    http.get('*/api/agenda/free-slots', ({ request }) => {
      const date = new URL(request.url).searchParams.get('date')
      return HttpResponse.json([
        { start: `${date}T10:00:00`, end: `${date}T11:00:00` },
        { start: `${date}T16:00:00`, end: `${date}T17:00:00` },
      ])
    }),
  )
  openToday()
  const people = within(await screen.findByRole('region', { name: 'Prossimo appuntamento per' }))
  await user.click(await people.findByRole('button', { name: 'Martina Rossi' }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Scegli i giorni' }))
  const first = toLocalDate(addDays(new Date(), 2))
  const second = toLocalDate(addDays(new Date(), 4))
  const dayButton = (date: string) =>
    sheet.getByRole('button', { name: new RegExp(`^${Number(date.slice(8))} `) })
  await user.click(await sheet.findByRole('button', { name: new RegExp(`^${Number(first.slice(8))} `) }))
  await user.click(dayButton(second))
  expect(dayButton(first)).toHaveAttribute('aria-pressed', 'true')
  expect(sheet.getByText('2 giorni selezionati')).toBeVisible()
  await user.click(sheet.getByRole('button', { name: 'Conferma' }))
  expect(await sheet.findByText(/Passaggio 2 di 4/)).toBeVisible()
  const longDay = (date: string) => {
    const text = new Date(`${date}T12:00:00`).toLocaleDateString('it-IT', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    })
    return text.charAt(0).toUpperCase() + text.slice(1)
  }
  // The day being booked is the sheet title.
  expect(await screen.findByRole('dialog', { name: longDay(first) })).toBeVisible()
  expect(sheet.getByText(/^Scegli un orario libero · Passaggio 2 di 4/)).toBeVisible()
  const tracker = within(await sheet.findByRole('list', { name: 'Giorni scelti' }))
  expect(tracker.getAllByRole('listitem')[0]!.firstElementChild).toHaveAttribute('aria-current', 'step')
  await user.click(await sheet.findByRole('button', { name: '10:00' }))
  expect(await sheet.findByText(/Passaggio 3 di 4/)).toBeVisible()
  // Feedback: the chosen time is confirmed and the first day is marked done in the tracker.
  expect(await screen.findByRole('dialog', { name: longDay(second) })).toBeVisible()
  // Announced only: the visible feedback is the tracker chip, so the times do not move.
  expect(sheet.getByText(/alle 10:00 · fissato/)).toHaveClass('sr-only')
  expect(tracker.getByRole('button', { name: /alle 10:00: cambia orario/ })).toBeVisible()
  expect(tracker.getAllByRole('listitem')[1]!.firstElementChild).toHaveAttribute('aria-current', 'step')
  await user.click(sheet.getByRole('button', { name: 'Giorno precedente' }))
  expect(await sheet.findByRole('button', { name: '10:00', pressed: true })).toBeVisible()
  await user.click(sheet.getByRole('button', { name: '10:00' }))
  await user.click(await sheet.findByRole('button', { name: '16:00' }))
  expect(await sheet.findByText(/Passaggio 4 di 4/)).toBeVisible()
  const review = within(sheet.getByRole('list', { name: 'Conferma gli appuntamenti' }))
  expect(review.getAllByRole('listitem')).toHaveLength(2)
  expect(review.getAllByRole('listitem')[1]).toHaveTextContent('16:00')
  // Same package badge as the agenda (icon + lessons left) instead of a price.
  expect(within(review.getAllByRole('listitem')[1]!).getByTestId('session-package')).toBeVisible()

  await user.click(review.getByRole('button', { name: /Modifica appuntamento: .*10:00/ }))
  const detail = await screen.findByRole('dialog', { name: 'Dettaglio appuntamento' })
  fireEvent.change(within(detail).getByLabelText('Ora di inizio'), { target: { value: '11:00' } })
  await user.click(within(detail).getByRole('button', { name: 'Applica' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Dettaglio appuntamento' })).toBeNull())
  expect(review.getAllByRole('listitem')[0]).toHaveTextContent('11:00')
  expect(getDb().sessions.some((s) => s.startDate.startsWith(`${first}T11:00`))).toBe(false)

  await user.click(sheet.getByRole('button', { name: 'Conferma' }))
  await waitFor(() =>
    expect(
      getDb()
        .sessions.filter(
          (s) =>
            s.status === 'PLANNED' &&
            [`${first}T11:00`, `${second}T16:00`].some((start) => s.startDate.startsWith(start)),
        )
        .map((s) => getDb().participants.find((p) => p.sessionId === s.id)?.clientId),
    ).toEqual([seedIds.clients.martina, seedIds.clients.martina]),
  )
  expect(await screen.findByText('2 appuntamenti programmati')).toBeVisible()
})

it('shows the lesson price in the review when no package covers it', async () => {
  mutateDb((db) => {
    db.sessions.find((s) => s.id === seedIds.sessions.martinaNextWeek)!.status = 'CANCELLED'
    db.packages = []
  })
  const user = userEvent.setup()
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(9, 15, 0, 0)))
  server.use(
    http.get('*/api/agenda/free-slots', ({ request }) => {
      const date = new URL(request.url).searchParams.get('date')
      return HttpResponse.json([{ start: `${date}T10:00:00`, end: `${date}T11:00:00` }])
    }),
  )
  openToday()
  const people = within(await screen.findByRole('region', { name: 'Prossimo appuntamento per' }))
  await user.click(await people.findByRole('button', { name: 'Martina Rossi' }))
  const sheet = within(await screen.findByRole('dialog', { name: 'Scegli i giorni' }))
  await user.click((await sheet.findAllByRole('button', { name: /^\d+ / }))[0]!)
  await user.click(sheet.getByRole('button', { name: 'Conferma' }))
  await user.click(await sheet.findByRole('button', { name: '10:00' }))
  const row = within(await sheet.findByRole('list', { name: 'Conferma gli appuntamenti' }))
    .getByRole('listitem')
  expect(row).toHaveTextContent(/\d+,\d{2}\s€/)
  expect(within(row).queryByTestId('session-package')).toBeNull()
})

it('lists the lesson underway in "Da sistemare" as soon as it starts', async () => {
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(8, 59, 0, 0)))
  const { unmount } = openToday()
  const before = within(await screen.findByRole('region', { name: 'Da sistemare' }))
  expect(before.queryByRole('link', { name: /09:00.*Martina Rossi/ })).toBeNull()
  unmount()
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(9, 0, 0, 0)))
  openToday()
  const issues = within(await screen.findByRole('region', { name: 'Da sistemare' }))
  const row = (
    await issues.findByRole('link', { name: /09:00.*Martina Rossi.*Lezione in corso da chiudere/ })
  ).closest('li')!
  expect(within(row).getByRole('button', { name: 'Completa' })).toBeEnabled()
})

it.each([
  [8, 0, 1, '3 sedute rimanenti oggi'],
  [17, 25, 3, '1 seduta rimanente oggi'],
  [17, 50, 4, 'Nessuna seduta rimanente oggi'],
] as const)(
  'counts remaining sessions at %i:%i including a session until it ends',
  async (h, m, finished, text) => {
    cancelTodayCourseOccurrences()
    mutateDb((db) => {
      db.sessions.find((s) => s.id === seedIds.sessions.martinaToday)!.status = 'COMPLETED'
    })
    vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(h, m, 0, 0)))
    openToday()
    const bar = await screen.findByRole('progressbar', {
      name: 'Avanzamento della giornata lavorativa',
    })
    expect(bar.children).toHaveLength(4)
    expect(bar).toHaveClass('flex-nowrap')
    expect(bar.querySelectorAll('[data-outcome="upcoming"]')).toHaveLength(4 - finished)
    expect(bar).toHaveAttribute('aria-valuenow', String(finished))
    expect(bar).toHaveAttribute('aria-valuemax', '4')
    expect(screen.getByText(text)).toBeVisible()
  },
)

it('colours each workday dot by the session outcome', async () => {
  cancelTodayCourseOccurrences()
  mutateDb((db) => {
    const status = (id: string, value: 'COMPLETED' | 'NO_SHOW' | 'CANCELLED') => {
      db.sessions.find((s) => s.id === id)!.status = value
    }
    status(seedIds.sessions.martinaToday, 'COMPLETED')
    status(seedIds.sessions.lorenzoProvisional, 'COMPLETED')
    db.participants.find((p) => p.sessionId === seedIds.sessions.lorenzoProvisional)!.paid = false
    status(seedIds.sessions.andreaExhausted, 'NO_SHOW')
  })
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(17, 55, 0, 0)))
  openToday()
  const bar = await screen.findByRole('progressbar', {
    name: 'Avanzamento della giornata lavorativa',
  })
  expect([...bar.children].map((dot) => dot.getAttribute('data-outcome'))).toEqual([
    'paid',
    'unpaid',
    'noShow',
    'pending',
  ])
  expect(bar.children[1]).toHaveClass('bg-warning')
  expect(bar.children[2]).toHaveClass('bg-destructive')
  expect(bar).toHaveAttribute(
    'aria-valuetext',
    expect.stringContaining('Completata: 1, Non pagata: 1, Da chiudere: 1, Assente: 1'),
  )
})

it('keeps sessions with unresolved package references actionable', async () => {
  vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(19, 0, 0, 0)))
  const user = userEvent.setup()
  server.use(http.get('*/api/packages', () => HttpResponse.json([])))
  openToday()
  const issues = within(await screen.findByRole('region', { name: 'Da sistemare' }))
  const unresolved = await issues.findByRole('link', {
    name: /Martina Rossi.*Verifica i pacchetti/,
  })
  expect(unresolved.getAttribute('href')).toContain(seedIds.sessions.martinaToday)
  const row = unresolved.closest('li')!
  const noShow = within(row).getByRole('button', { name: 'Assente' })
  expect(noShow).toBeEnabled()
  await user.click(noShow)
  await waitFor(() =>
    expect(
      getDb().sessions.find((session) => session.id === seedIds.sessions.martinaToday)?.status,
    ).toBe('NO_SHOW'),
  )
})
