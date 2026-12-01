import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { routes } from '@/app/router'
import { getDb } from '@/mocks/db'
import { buildOverview } from '@/mocks/handlers/overview'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { PRIVACY_STORAGE_KEY } from '@/privacy/privacy'
import { renderRoutes, signIn } from '@/test/utils'
import { toLocalDate } from '@/lib/dates'

function renderOverview({ desktop = false }: { desktop?: boolean } = {}) {
  globalThis.__mediaMatches = (query) => desktop && query.includes('min-width: 1024px')
  window.scrollTo = () => undefined
  signIn()
  return renderRoutes(routes, '/panoramica')
}

describe('OverviewPage', () => {
  beforeEach(() => {
    localStorage.removeItem(PRIVACY_STORAGE_KEY)
  })

  it('is the landing page of "/"', async () => {
    globalThis.__mediaMatches = () => false
    window.scrollTo = () => undefined
    signIn()
    const { router } = renderRoutes(routes, '/')
    expect(await screen.findByRole('heading', { level: 1, name: 'Panoramica' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/panoramica')
  })

  it('shows skeletons, then today and tomorrow, income, week counters and the amounts to collect', async () => {
    renderOverview()
    expect(screen.getByRole('status')).toHaveTextContent('Caricamento…')
    const today = await screen.findByTestId('overview-today')
    const expected = buildOverview(getDb(), new Date())
    expect(within(today).getAllByTestId('overview-appointment')).toHaveLength(
      expected.todayAppointments.length,
    )
    expect(
      within(screen.getByTestId('overview-tomorrow')).queryAllByTestId('overview-appointment'),
    ).toHaveLength(expected.tomorrowAppointments.length)

    // A row deep-links into the Agenda day with the session sheet (same URL as the push).
    const first = expected.todayAppointments[0]
    if (first) {
      const link = within(today).getAllByRole('link')[0]
      expect(link).toHaveAttribute(
        'href',
        `/agenda?vista=giorno&data=${toLocalDate(new Date())}&sessione=${first.sessionId}`,
      )
    }

    const income = screen.getByTestId('overview-income')
    expect(within(income).getByText('Settimana')).toBeVisible()
    expect(within(income).getByText('Previsti')).toBeVisible()
    expect(screen.getByTestId('overview-week-lessons')).toHaveTextContent(
      String(expected.week.plannedLessons),
    )
    expect(screen.getByTestId('overview-week-clients')).toHaveTextContent(
      String(expected.week.bookedClients),
    )
    const unpaid = screen.getByTestId('overview-unpaid')
    expect(within(unpaid).queryAllByTestId('overview-unpaid-row')).toHaveLength(
      expected.unpaidByClient.length,
    )
  })

  it('resolves client names and links "Da incassare" to the client', async () => {
    server.use(
      http.get('*/api/overview', () =>
        HttpResponse.json({
          income: { weekCents: 12000, monthCents: 34000, yearCents: 560000, forecastCents: 9000 },
          week: { bookedClients: 3, plannedLessons: 5 },
          todayAppointments: [],
          tomorrowAppointments: [],
          unpaidByClient: [
            { clientId: seedIds.clients.martina, sessionCount: 2, totalCents: 9000 },
          ],
        }),
      ),
    )
    renderOverview({ desktop: true })
    const unpaid = await screen.findByTestId('overview-unpaid')
    const row = await within(unpaid).findByRole('link', { name: /Martina Rossi/ })
    expect(row).toHaveAttribute('href', `/clienti/${seedIds.clients.martina}`)
    expect(row).toHaveTextContent('2 lezioni')
    expect(row).toHaveTextContent('90,00')
    expect(screen.getByTestId('overview-income-year')).toHaveTextContent('5.600,00')
    expect(screen.getByText('Nessun appuntamento oggi.')).toBeVisible()
    expect(screen.getByText('Nessun appuntamento domani.')).toBeVisible()
  })

  it('privacy mode hides every amount', async () => {
    localStorage.setItem(PRIVACY_STORAGE_KEY, '1')
    server.use(
      http.get('*/api/overview', () =>
        HttpResponse.json({
          income: { weekCents: 12000, monthCents: 34000, yearCents: 560000, forecastCents: 9000 },
          week: { bookedClients: 3, plannedLessons: 5 },
          todayAppointments: [
            {
              sessionId: 'x1',
              time: '09:00:00',
              durationMinutes: 60,
              serviceId: null,
              courseId: null,
              clientIds: [seedIds.clients.martina],
              totalPriceCents: 4500,
              status: 'PLANNED',
            },
          ],
          tomorrowAppointments: [],
          unpaidByClient: [
            { clientId: seedIds.clients.martina, sessionCount: 1, totalCents: 4500 },
          ],
        }),
      ),
    )
    const { container } = renderOverview()
    await screen.findByTestId('overview-income-year')
    await waitFor(() => {
      expect(screen.getAllByText('Martina Rossi').length).toBeGreaterThan(0)
    })
    expect(container.innerHTML).not.toMatch(/\d,\d{2}/)
    expect(screen.getAllByTestId('amount-mask').length).toBeGreaterThanOrEqual(6)
  })

  it('shows an error with retry', async () => {
    server.use(
      http.get('*/api/overview', () =>
        HttpResponse.json(
          { status: 500, error: 'x', message: 'boom', details: [], timestamp: '' },
          { status: 500 },
        ),
      ),
    )
    renderOverview()
    expect(await screen.findByText('Impossibile caricare la panoramica.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Riprova' })).toBeVisible()
  })

  it('shortcuts open the existing editors', async () => {
    renderOverview()
    const nav = await screen.findByRole('navigation', { name: 'Scorciatoie' })
    expect(within(nav).getByRole('link', { name: 'Nuovo appuntamento' })).toHaveAttribute(
      'href',
      '/agenda?appuntamento=new',
    )
    expect(within(nav).getByRole('link', { name: 'Nuovo cliente' })).toHaveAttribute(
      'href',
      '/clienti?editor=new',
    )
    expect(within(nav).getByRole('link', { name: 'Nuovo pacchetto' })).toHaveAttribute(
      'href',
      '/pacchetti?pacchetto=new&tipo=lezioni',
    )
  })
})
