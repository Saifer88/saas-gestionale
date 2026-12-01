import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { CalendarView } from '@/api/types'
import { addDays, parseLocalDate, startOfWeekMonday, toLocalDate } from '@/lib/dates'
import { getDb, mutateDb } from '@/mocks/db'
import { calendarSlots, usedCredits } from '@/mocks/derive'
import { API } from '@/mocks/handlers/utils'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { captureRequests, renderAgenda } from './helpers'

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

describe('AgendaPage — phone day view', () => {
  it("renders today's seed sessions with names, prices, packages and status", async () => {
    renderAgenda('/agenda')
    expect(await screen.findByRole('heading', { level: 1, name: 'Agenda' })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getAllByTestId('session-card').length).toBeGreaterThanOrEqual(4)
    })
    const martina = card(ids.martinaToday)
    expect(martina).toHaveTextContent('09:00 – 10:00')
    expect(martina).toHaveTextContent('Martina Rossi')
    expect(within(martina).getByRole('img', { name: 'Lezione da pacchetto' })).toBeInTheDocument()
    // Package only: no accounting dot, no paid toggle.
    expect(within(martina).queryByTestId('accounting-dot')).not.toBeInTheDocument()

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
    expect(within(group).getByRole('button', { name: 'Pagato: Elena De Luca' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    // Empty hours offer a quick "+".
    expect(
      screen.getByRole('button', { name: 'Nuovo appuntamento alle 07:00' }),
    ).toBeInTheDocument()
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
    await user.selectOptions(screen.getByRole('combobox', { name: 'Stato' }), 'PROVISIONAL')
    await waitFor(() => {
      expect(screen.getAllByTestId('session-card').map((c) => c.dataset.sessionId)).toEqual([
        ids.lorenzoProvisional,
      ])
    })
    await user.selectOptions(screen.getByRole('combobox', { name: 'Stato' }), '')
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
    renderAgenda('/agenda')
    await waitFor(() => {
      expect(card(ids.martinaToday)).toBeInTheDocument()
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
})
