import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { CalendarView } from '@/api/types'
import { addDays, parseLocalDate, startOfWeekMonday, toLocalDate } from '@/lib/dates'
import { getDb, mutateDb } from '@/mocks/db'
import { calendarSlots, usedCredits } from '@/mocks/derive'
import { API } from '@/mocks/handlers/utils'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { renderRoutes, signIn } from '@/test/utils'
import { AgendaPage } from '../AgendaPage'
import { captureRequests, renderAgenda } from './helpers'
import { pickOption } from '@/test/select'

const { sessions: ids, packages, clients, services } = seedIds

const card = (id: string) => {
  const found = screen
    .getAllByTestId('session-card')
    .find((element) => element.dataset.sessionId === id)
  if (!found) throw new Error(`card ${id} not rendered`)
  return found
}

afterEach(() => {
  server.events.removeAllListeners()
})

describe('AgendaPage — period summary', () => {
  it('does not present a failed calendar as an empty period', async () => {
    const unavailable = vi.fn(() => new HttpResponse(null, { status: 503 }))
    server.use(http.get(`${API}/agenda`, unavailable))
    signIn()
    renderRoutes([{ path: '/agenda', Component: AgendaPage }], '/agenda')
    const totals = within(screen.getByTestId('period-totals'))
    expect(await totals.findByText('Riepilogo non disponibile.')).toBeVisible()
    expect(unavailable).toHaveBeenCalled()
    expect(totals.queryByText(/0 appuntamenti|0,00/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Riprova' })).toBeVisible()
  })

  it('shows zero for a genuinely empty period with no distribution', async () => {
    renderAgenda('/agenda?vista=giorno&data=2038-01-02', { desktop: true })
    const totals = within(await screen.findByTestId('period-totals'))
    expect(await totals.findByText(/0 appuntamenti/)).toBeVisible()
    expect(await totals.findByRole('img', { name: 'Nessun importo da ripartire.' })).toBeVisible()
    expect(totals.getAllByText(/0,00/)).toHaveLength(3)
  })

  it('keeps the session count when package totals are unavailable', async () => {
    server.use(
      http.get(`${API}/agenda`, () => {
        const slots = calendarSlots(getDb(), 'DAY', new Date()).filter(
          (slot) => slot.id === ids.martinaToday || slot.id === ids.lorenzoProvisional,
        )
        return HttpResponse.json(slots)
      }),
    )
    server.use(http.get(`${API}/packages`, () => new HttpResponse(null, { status: 503 })))
    renderAgenda('/agenda?vista=giorno', { desktop: true })
    const totals = within(await screen.findByTestId('period-totals'))
    expect(await totals.findByText(/2 appuntamenti/)).toBeVisible()
    expect(totals.getByText('Importi non disponibili per questo periodo.')).toBeVisible()
    expect(totals.queryByTestId('totals-ratio')).not.toBeInTheDocument()
  })
})

describe('AgendaPage — phone day view', () => {
  it('week arrows land on Monday going forward and on Friday going back', async () => {
    const user = userEvent.setup()
    // Wednesday 12 March 2025, weekends hidden (default).
    const { router } = renderAgenda('/agenda?vista=giorno&data=2025-03-12')
    await user.click(await screen.findByRole('button', { name: 'Settimana successiva' }))
    await waitFor(() => expect(router.state.location.search).toContain('data=2025-03-17'))
    await user.click(screen.getByRole('button', { name: 'Settimana precedente' }))
    await waitFor(() => expect(router.state.location.search).toContain('data=2025-03-14'))
  })

  it('shows "Nuovo appuntamento" as a floating button on the page, not inside the header', async () => {
    renderAgenda('/agenda?vista=giorno')
    const fab = await screen.findByRole('button', { name: 'Nuovo appuntamento' })
    expect(fab).toHaveClass('fixed')
    expect(fab.parentElement).toBe(document.body)
    expect(screen.getByTestId('page-header')).not.toContainElement(fab)
  })

  it("renders today's seed sessions with names, prices, packages and status", async () => {
    renderAgenda('/agenda')
    expect(await screen.findByRole('heading', { level: 1, name: 'Agenda' })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getAllByTestId('session-card').length).toBeGreaterThanOrEqual(4)
    })
    const martina = card(ids.martinaToday)
    expect(martina).toHaveTextContent('09:00 – 10:00')
    expect(martina).toHaveTextContent('Martina Rossi')
    // Phones: the service name is not shown on the card (screen readers still get it).
    expect(within(martina).getByText('Personal training')).toHaveClass('sr-only')
    expect(
      await within(martina).findByRole('button', { name: /09:00 – 10:00.*Personal training/ }),
    ).toBeVisible()
    const balance = await within(martina).findByTestId('session-package')
    expect(balance).toHaveTextContent('6 lezioni rimaste su 10')
    expect(balance).toHaveTextContent('Pacchetto pagato')
    // Compact like a price: just the lessons left; the € mark only for unpaid packages.
    expect(balance.querySelector('[aria-hidden="true"]')).toHaveTextContent(/^6$/)
    expect(balance).toHaveAttribute('data-state', 'ok')
    expect(within(balance).queryByTestId('package-unpaid')).toBeNull()
    // One square per lesson next to the count; the breakdown is in the badge text.
    expect(balance).toHaveTextContent('4 completate · 2 prenotate · 4 disponibili')
    const usage = within(martina).getByTestId('package-usage')
    expect(usage).toHaveAttribute('aria-hidden', 'true')
    expect(usage.querySelectorAll('[data-slot]')).toHaveLength(10)
    expect(usage.querySelectorAll('[data-slot="done"]')).toHaveLength(4)
    // Today's lesson is the first booking after the 4 completed ones: square 5, outlined.
    await waitFor(() => {
      expect(usage.querySelectorAll('[data-current]')).toHaveLength(1)
    })
    expect(usage.querySelectorAll('[data-slot]')[4]).toHaveAttribute('data-current', 'true')
    expect(balance).toHaveTextContent('Questa è la lezione 5 di 10')
    expect(within(martina).queryByTestId('accounting-dot')).not.toBeInTheDocument()
    expect(within(martina).queryByRole('button', { name: /Pagato/ })).not.toBeInTheDocument()

    const lorenzo = card(ids.lorenzoProvisional)
    expect(lorenzo).toHaveAttribute('data-status', 'PROVISIONAL')
    expect(lorenzo).toHaveTextContent('Provvisorio')
    expect(
      within(lorenzo).getByRole('button', { name: 'Conferma appuntamento provvisorio' }),
    ).toBeInTheDocument()

    const group = card(ids.groupToday)
    expect(group).toHaveTextContent('Elena De Luca')
    expect(group).toHaveTextContent(/15,00\s€/)
    expect(group).toHaveTextContent('Portare gli elastici nuovi.')
    const elenaPaid = within(group).getByRole('button', { name: 'Pagato: Elena De Luca' })
    expect(elenaPaid).toHaveAttribute('aria-pressed', 'false')
    expect(within(group).getAllByTestId('session-package')).toHaveLength(2)
    const giulia = within(group).getByText('Giulia Esposito').closest('li')!
    expect(within(giulia).getByTestId('session-package')).toHaveTextContent(
      'A tempo · Pacchetto pagato',
    )
    // Accounting is a read-only label per direct payer (not a button).
    expect(within(group).getByRole('img', { name: 'Contabilità: nero' })).toHaveAttribute(
      'data-black',
      'true',
    )
    expect(within(group).getAllByTestId('accounting-dot')).toHaveLength(1)
    expect(
      within(card(ids.lorenzoProvisional)).getByRole('img', { name: 'Contabilità: bianco' }),
    ).toHaveAttribute('data-black', 'false')
    expect(within(group).queryByRole('button', { name: /Contabilità/ })).not.toBeInTheDocument()
    // Empty hours offer a quick "+".
    expect(
      screen.getByRole('button', { name: 'Nuovo appuntamento alle 07:00' }),
    ).toBeInTheDocument()
  })

  it('tells a fully booked package apart from a completed one', async () => {
    mutateDb((db) => {
      db.packages.find((p) => p.id === packages.martina)!.capacity = 6
    })
    renderAgenda('/agenda')
    const martina = await within(
      await waitFor(() => card(ids.martinaToday)),
    ).findByTestId('session-package')
    // The rest of Martina's lessons is booked: still the count, amber, explained in the hint.
    expect(martina).toHaveAttribute('data-state', 'booked')
    expect(martina.querySelector('[aria-hidden="true"]')).toHaveTextContent(/^2$/)
    expect(martina).toHaveTextContent('Tutte le lezioni rimaste sono già prenotate')
    expect(martina).not.toHaveTextContent('Tutte le lezioni sono state svolte')
    // Andrea has done all 5 lessons.
    const andrea = within(card(ids.andreaExhausted)).getByTestId('session-package')
    expect(andrea).toHaveAttribute('data-state', 'done')
    expect(within(andrea).getByTestId('package-done')).toBeInTheDocument()
    expect(andrea.querySelector('[aria-hidden="true"]')).toHaveTextContent(/^$/)
    expect(
      within(card(ids.andreaExhausted)).queryByTestId('package-usage'),
    ).not.toBeInTheDocument()
    expect(andrea).toHaveTextContent('Tutte le lezioni sono state svolte')
  })

  it('cuts a long first name to initials, keeping the full name for screen readers', async () => {
    mutateDb((db) => {
      const martina = db.clients.find((c) => c.id === clients.martina)!
      martina.firstName = 'Maria Martina'
      martina.lastName = 'Rossi Esposito'
    })
    renderAgenda('/agenda')
    const martina = await waitFor(() => card(ids.martinaToday))
    const short = await within(martina).findByText('M. M. Rossi Esposito')
    expect(short).toHaveAttribute('aria-hidden', 'true')
    expect(within(martina).getByText('Maria Martina Rossi Esposito')).toHaveClass('sr-only')
  })

  it('marks an unpaid package with the € circle, like an unpaid lesson', async () => {
    mutateDb((db) => {
      db.packages.find((p) => p.id === packages.martina)!.paid = false
    })
    renderAgenda('/agenda')
    const balance = await within(
      await waitFor(() => card(ids.martinaToday)),
    ).findByTestId('session-package')
    expect(within(balance).getByTestId('package-unpaid')).toBeInTheDocument()
    expect(balance).toHaveTextContent('Pacchetto da pagare')
  })

  it('keeps exact prices beside each direct payer and toggles only the selected person', async () => {
    mutateDb((db) => {
      for (const p of db.participants.filter((p) => p.sessionId === ids.groupToday)) {
        if (p.clientId === clients.elena) p.priceCents = 1525
        if (p.clientId === clients.giulia) {
          p.packageId = null
          p.priceCents = 2849
        }
      }
    })
    renderAgenda('/agenda')
    await screen.findAllByTestId('session-card')
    const group = within(card(ids.groupToday))
    const elena = await group.findByRole('button', { name: 'Pagato: Elena De Luca' })
    const giulia = await group.findByRole('button', { name: 'Pagato: Giulia Esposito' })
    expect(elena.closest('li')).toHaveTextContent(/15,25\s€/)
    expect(giulia.closest('li')).toHaveTextContent(/28,49\s€/)
    await userEvent.setup().click(giulia)
    await waitFor(() => expect(giulia).toHaveAttribute('aria-pressed', 'true'))
    expect(elena).toHaveAttribute('aria-pressed', 'false')
  })

  it('shows the unavailability of the day', async () => {
    const wednesday = toLocalDate(addDays(startOfWeekMonday(new Date()), 2))
    renderAgenda(`/agenda?vista=giorno&data=${wednesday}`)
    const block = await screen.findByTestId('unavailability-card')
    expect(block).toHaveTextContent('Non disponibile · Visita medica')
    expect(block).toHaveTextContent('14:00 – 16:00')
    // 15:00 is covered by the block: no "+" there.
    expect(
      screen.queryByRole('button', { name: 'Nuovo appuntamento alle 15:00' }),
    ).not.toBeInTheDocument()
  })

  it('filters by status and searches by client name', async () => {
    const user = userEvent.setup()
    renderAgenda('/agenda')
    await waitFor(() => {
      expect(screen.getAllByTestId('session-card').length).toBeGreaterThanOrEqual(4)
    })
    await pickOption(user, screen.getByRole('combobox', { name: 'Stato' }), 'PROVISIONAL')
    await waitFor(() => {
      expect(screen.getAllByTestId('session-card').map((c) => c.dataset.sessionId)).toEqual([
        ids.lorenzoProvisional,
      ])
    })
    await pickOption(user, screen.getByRole('combobox', { name: 'Stato' }), '')
    await user.click(screen.getByRole('button', { name: 'Cerca cliente o servizio' }))
    await user.type(screen.getByRole('searchbox', { name: 'Cliente o servizio' }), 'martína')
    await waitFor(() => {
      expect(screen.getAllByTestId('session-card').map((c) => c.dataset.sessionId)).toEqual([
        ids.martinaToday,
      ])
    })
  })

  it('completes a package session: status COMPLETED and one credit consumed', async () => {
    const user = userEvent.setup()
    mutateDb((db) => {
      const pkg = db.packages.find((p) => p.id === packages.martina)
      const session = db.sessions.find((s) => s.id === ids.martinaToday)
      const service = db.services.find((s) => s.id === services.personal)
      if (!pkg || !session || !service) throw new Error('Missing lesson fixture')
      db.services.push({
        ...service,
        id: 'legacy',
        name: 'Pacchetto importato',
        importedPackagesOnly: true,
      })
      session.serviceId = pkg.serviceId = 'legacy'
      pkg.capacity = 5
    })
    renderAgenda('/agenda?stato=PLANNED')
    await waitFor(() => {
      expect(card(ids.martinaToday)).toHaveTextContent('Pacchetto importato')
    })
    expect(usedCredits(getDb(), packages.martina)).toBe(4)
    await user.click(
      within(card(ids.martinaToday)).getByRole('button', { name: 'Segna come completata' }),
    )
    await waitFor(() => {
      expect(card(ids.martinaToday)).toHaveAttribute('data-status', 'COMPLETED')
    })
    expect(
      within(card(ids.martinaToday)).getByRole('img', { name: 'Completato' }),
    ).toBeInTheDocument()
    expect(usedCredits(getDb(), packages.martina)).toBe(5)
    expect(
      await within(card(ids.martinaToday)).findByText('Completata · da 1 a 0 lezioni rimaste'),
    ).toBeVisible()
    await waitFor(() => expect(card(ids.martinaToday)).not.toHaveTextContent('Pacchetto importato'))
  })

  it('refuses to complete with an exhausted package, naming the client, without a request', async () => {
    const user = userEvent.setup()
    const requests = captureRequests()
    renderAgenda('/agenda')
    await waitFor(() => {
      expect(card(ids.andreaExhausted)).toBeInTheDocument()
    })
    await user.click(
      within(card(ids.andreaExhausted)).getByRole('button', { name: 'Segna come completata' }),
    )
    expect(
      await screen.findByText(
        'Il pacchetto di Andrea Bruno non ha lezioni residue: la lezione non può essere completata.',
      ),
    ).toBeInTheDocument()
    expect(requests.some((r) => r.path.endsWith('/complete'))).toBe(false)
    expect(within(card(ids.andreaExhausted)).queryByText(/^Completata ·/)).not.toBeInTheDocument()
    expect(card(ids.andreaExhausted)).toHaveAttribute('data-status', 'PLANNED')
  })

  it('toggles paid and confirms a provisional appointment', async () => {
    const user = userEvent.setup()
    renderAgenda('/agenda')
    await waitFor(() => {
      expect(card(ids.groupToday)).toBeInTheDocument()
    })
    await user.click(
      within(card(ids.groupToday)).getByRole('button', { name: 'Pagato: Elena De Luca' }),
    )
    await waitFor(() => {
      expect(
        within(card(ids.groupToday)).getByRole('button', { name: 'Pagato: Elena De Luca' }),
      ).toHaveAttribute('aria-pressed', 'true')
    })
    expect(
      getDb().participants.filter((p) => p.sessionId === ids.groupToday && p.paid),
    ).toHaveLength(1)
    await user.click(
      within(card(ids.lorenzoProvisional)).getByRole('button', {
        name: 'Conferma appuntamento provvisorio',
      }),
    )
    await waitFor(() => {
      expect(card(ids.lorenzoProvisional)).toHaveAttribute('data-status', 'PLANNED')
    })
  })
})

describe('AgendaPage — real backend slots (no GAP participants)', () => {
  it('falls back to the names from clientIds, without prices or toggles', async () => {
    server.use(
      http.get(`${API}/agenda`, ({ request }) => {
        const params = new URL(request.url).searchParams
        const view = (params.get('view') ?? 'WEEK') as CalendarView
        const day = parseLocalDate(params.get('reference')) ?? new Date()
        return HttpResponse.json(
          calendarSlots(getDb(), view, day).map(({ participants: _omit, ...slot }) => slot),
        )
      }),
    )
    renderAgenda('/agenda')
    await waitFor(() => {
      expect(card(ids.groupToday)).toBeInTheDocument()
    })
    const group = card(ids.groupToday)
    expect(group).toHaveTextContent('Elena De Luca')
    expect(group).toHaveTextContent('Giulia Esposito')
    expect(group).not.toHaveTextContent('15,00')
    expect(within(group).queryByRole('button', { name: /Pagato/ })).not.toBeInTheDocument()
    expect(within(group).queryByTestId('accounting-dot')).not.toBeInTheDocument()
  })
})

describe('AgendaPage — desktop week grid', () => {
  it('hides Saturday/Sunday without items and shows them when an item exists', async () => {
    const nextMonday = addDays(startOfWeekMonday(new Date()), 7)
    const reference = toLocalDate(nextMonday)
    const { unmount } = renderAgenda(`/agenda?data=${reference}`, { desktop: true })
    await screen.findAllByTestId('session-block')
    const headers = () => screen.getAllByTestId('grid-day-header').map((h) => h.dataset.date)
    expect(headers()).toEqual(
      [0, 1, 2, 3, 4].map((offset) => toLocalDate(addDays(nextMonday, offset))),
    )
    // Next Friday is "Ferie" (all-day row).
    expect(screen.getByTestId('week-grid')).toHaveTextContent('Non disponibile · Ferie')
    unmount()

    const saturday = toLocalDate(addDays(nextMonday, 5))
    mutateDb((db) => {
      db.sessions.push({
        id: '5e550000-0000-4000-8000-0000000000aa',
        startDate: `${saturday}T10:00:00`,
        durationMinutes: 60,
        serviceId: services.personal,
        courseId: null,
        notes: '',
        status: 'PLANNED',
        invoiceDate: null,
      })
      db.participants.push({
        id: '9a710000-0000-4000-8000-0000000000aa',
        sessionId: '5e550000-0000-4000-8000-0000000000aa',
        clientId: clients.lorenzo,
        priceCents: 5000,
        packageId: null,
        paymentMethod: 'CASH',
        paid: false,
        black: true,
      })
    })
    renderAgenda(`/agenda?data=${reference}`, { desktop: true })
    await screen.findAllByTestId('session-block')
    await waitFor(() => {
      expect(headers()).toEqual([
        ...[0, 1, 2, 3, 4].map((offset) => toLocalDate(addDays(nextMonday, offset))),
        saturday,
      ])
    })
  })

  it('shows payment badges and offers the paid action in the context menu (accounting is read-only)', async () => {
    const user = userEvent.setup()
    renderAgenda('/agenda', { desktop: true })
    const blocks = await screen.findAllByTestId('session-block')
    const block = (id: string) => blocks.find((b) => b.dataset.sessionId === id)!
    const lorenzo = within(block(ids.lorenzoProvisional)).getByTestId('block-payment')
    expect(lorenzo).toHaveTextContent(/50,00\s€/)
    expect(within(lorenzo).getByRole('button', { name: 'Pagato: Lorenzo Ricci' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(within(lorenzo).getByRole('img', { name: 'Contabilità: bianco' })).toBeInTheDocument()

    fireEvent.contextMenu(block(ids.groupToday))
    await user.click(await screen.findByRole('menuitem', { name: 'Segna come pagato' }))
    await waitFor(() => {
      const elena = getDb().participants.find(
        (p) => p.sessionId === ids.groupToday && p.packageId === null,
      )
      expect(elena?.paid).toBe(true)
    })

    fireEvent.contextMenu(block(ids.lorenzoProvisional))
    await screen.findByRole('menuitem', { name: 'Apri' })
    expect(screen.queryByRole('menuitem', { name: /Imposta/ })).not.toBeInTheDocument()
  })

  it('uses a compact hour scale and keeps the client visible in short sessions', async () => {
    mutateDb((db) => {
      db.sessions.find((s) => s.id === ids.martinaToday)!.durationMinutes = 30
    })
    renderAgenda('/agenda', { desktop: true })
    const blocks = await screen.findAllByTestId('session-block')
    const block = (id: string) => blocks.find((b) => b.dataset.sessionId === id)!
    expect(block(ids.lorenzoProvisional).parentElement).toHaveStyle({ height: '62px' })
    const short = block(ids.martinaToday)
    expect(short.parentElement).toHaveStyle({ height: '30px' })
    const [header, row] = within(short).getAllByTitle('Martina Rossi')
    expect(header).toHaveClass('text-foreground')
    expect(row?.closest('.sr-only')).not.toBeNull()
  })

  it('a package-only block has no paid action', async () => {
    renderAgenda('/agenda', { desktop: true })
    const blocks = await screen.findAllByTestId('session-block')
    fireEvent.contextMenu(blocks.find((b) => b.dataset.sessionId === ids.martinaToday)!)
    expect(await screen.findByRole('menuitem', { name: 'Apri' })).toBeInTheDocument()
    expect(
      screen.queryByRole('menuitem', { name: /Segna come (non )?pagato/ }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /Imposta/ })).not.toBeInTheDocument()
  })
})
