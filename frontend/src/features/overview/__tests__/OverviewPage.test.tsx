import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { routes } from '@/app/router'
import type { Overview } from '@/api/types'
import { server } from '@/mocks/node'
import { buildOverview } from '@/mocks/handlers/overview'
import { getDb, mutateDb } from '@/mocks/db'
import { seedIds } from '@/mocks/seed'
import { PRIVACY_STORAGE_KEY } from '@/privacy/privacy'
import { renderRoutes, signIn } from '@/test/utils'

function renderOverview({ desktop = false, path = '/panoramica' } = {}) {
  globalThis.__mediaMatches = (query) => desktop && query.includes('min-width: 1024px')
  window.scrollTo = () => undefined
  signIn()
  return renderRoutes(routes, path)
}

const breakdown = (net: number) => ({
  blackCents: 150_000,
  whiteCents: 1_583_300,
  rivalsaCents: 63_332,
  inpsCents: 309_079,
  taxCents: 43_825,
  expensesCents: 1_030_000,
  netCents: net,
})

/** A fixed payload with distinctive figures. */
function payload(overrides: Partial<Overview> = {}): Overview {
  return {
    period: {
      anchor: '2026-05-15',
      weekStart: '2026-05-11',
      monthStart: '2026-05-01',
      yearStart: '2026-01-01',
    },
    income: { weekCents: 12_000, monthCents: 34_000, yearCents: 560_000, forecastCents: 9000 },
    expenses: { weekCents: 1100, monthCents: 22_000, yearCents: 330_000, futureCents: 44_000 },
    netProfit: { month: breakdown(777_700), year: breakdown(-123_400) },
    personal: {
      month: { personalExpensesCents: 5500, balanceCents: 88_800 },
      year: { personalExpensesCents: 66_000, balanceCents: -99_900 },
    },
    bestClients: {
      month: [
        { clientId: seedIds.clients.martina, totalCents: 41_100 },
        { clientId: seedIds.clients.chiara, totalCents: 20_200 },
      ],
      year: [],
    },
    unpaidByClient: [{ clientId: seedIds.clients.martina, sessionCount: 2, totalCents: 9000 }],
    netHourlyCents: 4800,
    conversions: {
      params: {
        rivalsaBps: 400,
        coefficientBps: 7800,
        inpsRateBps: 2607,
        taxRateBps: 500,
        cardFeeBps: 140,
        cardFeeFixedCents: 10,
        stripeFeeBps: 150,
        stripeFeeFixedCents: 25,
      },
      rows: [
        {
          grossCents: 60_000,
          cashCents: 60_000,
          whiteCents: 44_226,
          cardCents: 43_376,
          stripeCents: 43_301,
        },
      ],
    },
    ...overrides,
  }
}

function serve(data: Overview, seen?: URL[]) {
  server.use(
    http.get('*/api/overview', ({ request }) => {
      seen?.push(new URL(request.url))
      return HttpResponse.json(data)
    }),
  )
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

  it('shows skeletons, then every section of the old overview and no appointments', async () => {
    renderOverview()
    expect(screen.getByRole('status')).toHaveTextContent('Caricamento…')
    const income = await screen.findByTestId('overview-income')
    for (const name of [
      'Incassi',
      'Spese',
      'Utile netto reale',
      'Spese personali',
      'Netto paga oraria',
      'Migliori clienti',
      'Conversioni',
      'Da incassare',
    ]) {
      expect(screen.getByRole('heading', { name })).toBeVisible()
    }
    expect(within(income).getByText('Previsti')).toBeVisible()
    // The appointments card and the weekly counters are gone.
    for (const id of ['overview-today', 'overview-tomorrow', 'overview-week']) {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument()
    }
    expect(screen.queryByText('Oggi', { selector: 'h2' })).not.toBeInTheDocument()
    expect(screen.queryByText('Domani')).not.toBeInTheDocument()
    const expected = buildOverview(getDb(), new Date())
    expect(
      within(screen.getByTestId('overview-unpaid')).queryAllByTestId('overview-unpaid-row'),
    ).toHaveLength(expected.unpaidByClient.length)
  })

  it('renders the figures of the payload', async () => {
    serve(payload())
    renderOverview({ desktop: true })
    await screen.findByTestId('overview-income')
    expect(screen.getByTestId('overview-income-year')).toHaveTextContent('5.600,00')
    expect(screen.getByTestId('overview-expenses-future')).toHaveTextContent('440,00')
    const net = screen.getByTestId('overview-net-month')
    expect(net).toHaveTextContent('7.777,00')
    expect(within(net).getByText('Utile', { selector: '.sr-only' })).toBeInTheDocument()
    expect(within(screen.getByTestId('overview-net-year')).getByText('Perdita')).toBeInTheDocument()
    expect(screen.getByTestId('overview-personal-month')).toHaveTextContent('888,00')
    expect(screen.getByTestId('overview-hourly')).toHaveTextContent('48,00')
    const best = screen.getByTestId('overview-best-month')
    const rows = within(best).getAllByTestId('overview-best-row')
    expect(rows[0]).toHaveTextContent('Martina Rossi')
    expect(rows[0]).toHaveTextContent('1° posto')
    expect(rows[1]).toHaveTextContent('2° posto')
    expect(
      within(screen.getByTestId('overview-best-year')).getByText('Nessun cliente nel periodo.'),
    ).toBeVisible()
    const row = await within(screen.getByTestId('overview-unpaid')).findByRole('link', {
      name: /Martina Rossi/,
    })
    expect(row).toHaveAttribute('href', `/clienti/${seedIds.clients.martina}`)
    expect(row).toHaveTextContent('2 lezioni')
    // Conversions are open on desktop, with the fixed row.
    expect(
      within(screen.getByTestId('overview-conversions')).getAllByTestId('conversion-row'),
    ).toHaveLength(1)
    expect(screen.getByTestId('conversion-60000-white')).toHaveTextContent('442,26')
  })

  it('shows a dash when the net hourly rate is not available', async () => {
    serve(payload({ netHourlyCents: null }))
    renderOverview()
    const stat = await screen.findByTestId('overview-hourly')
    expect(within(stat).getByText('Non disponibile')).toBeInTheDocument()
  })

  it('conversions: collapsed on a phone, the input row converts a free amount', async () => {
    const user = userEvent.setup()
    serve(payload())
    renderOverview()
    const toggle = await screen.findByTestId('conversions-toggle')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('conversion-row')).not.toBeInTheDocument()
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.type(screen.getByLabelText('Altro importo (€)'), '600')
    // 600 € gross → 442,26 € white, 433,76 € card, 433,01 € Stripe (Swift golden values).
    expect(screen.getByTestId('conversion-custom-white')).toHaveTextContent('442,26')
    expect(screen.getByTestId('conversion-custom-card')).toHaveTextContent('433,76')
    expect(screen.getByTestId('conversion-custom-stripe')).toHaveTextContent('433,01')
  })

  it('the month stepper changes the anchor of the request and is kept in the URL', async () => {
    const user = userEvent.setup()
    const seen: URL[] = []
    serve(payload(), seen)
    const { router } = renderOverview()
    await screen.findByTestId('overview-period')
    expect(screen.getByTestId('period-today')).toBeDisabled()
    const today = seen[0]?.searchParams.get('reference')
    expect(seen[0]?.searchParams.get('anchor')).toBe(today)
    await user.click(screen.getByRole('button', { name: 'Mese precedente' }))
    await waitFor(() => {
      expect(router.state.location.search).toBe('?mese=-1')
    })
    await waitFor(() => {
      expect(seen.some((url) => url.searchParams.get('anchor') !== today)).toBe(true)
    })
    const last = seen[seen.length - 1]
    expect(last?.searchParams.get('reference')).toBe(today)
    expect(last?.searchParams.get('anchor')?.slice(0, 7)).not.toBe(today?.slice(0, 7))
    await user.click(screen.getByTestId('period-today'))
    await waitFor(() => {
      expect(router.state.location.search).toBe('')
    })
  })

  it('starts on the month of the URL', async () => {
    const seen: URL[] = []
    serve(payload(), seen)
    renderOverview({ path: '/panoramica?mese=-2' })
    await screen.findByTestId('overview-period')
    const first = seen[0]
    expect(first?.searchParams.get('anchor')?.slice(0, 7)).not.toBe(
      first?.searchParams.get('reference')?.slice(0, 7),
    )
    expect(screen.getByTestId('period-today')).toBeEnabled()
  })

  it('links package-only debts to packages instead of opening the lesson settlement', async () => {
    mutateDb((db) => {
      const pkg = db.packages[0]
      if (!pkg) throw new Error('Missing package fixture')
      db.packages.push({
        ...pkg,
        id: 'unpaid-package',
        clientId: seedIds.clients.beatrice,
        priceCents: 35000,
        paid: false,
        inLegacyHistory: false,
      })
    })
    renderOverview({ desktop: true })
    const unpaid = await screen.findByTestId('overview-unpaid')
    const row = await within(unpaid).findByRole('row', { name: /Beatrice Lombardi/ })
    expect(row).toHaveTextContent('350,00')
    expect(row).toHaveTextContent('Pacchetti da pagare')
    expect(within(row).queryByRole('button', { name: /^Salda / })).not.toBeInTheDocument()
    expect(within(row).getByRole('link', { name: 'Pacchetti' })).toHaveAttribute(
      'href',
      `/pacchetti?cliente=${seedIds.clients.beatrice}`,
    )
  })

  it('"Salda" lists the lessons, confirms and the client leaves the list', async () => {
    const user = userEvent.setup()
    renderOverview({ desktop: true })
    const unpaid = await screen.findByTestId('overview-unpaid')
    const rows = within(unpaid).getAllByTestId('overview-unpaid-row')
    const count = rows.length
    expect(count).toBeGreaterThan(0)
    const first = rows[0]
    if (!first) throw new Error('no unpaid row')
    await user.click(within(first).getByRole('button', { name: /^Salda / }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findAllByTestId('settle-lesson')).not.toHaveLength(0)
    await user.click(within(dialog).getByTestId('settle-confirm'))
    await waitFor(() => {
      expect(
        within(screen.getByTestId('overview-unpaid')).queryAllByTestId('overview-unpaid-row'),
      ).toHaveLength(count - 1)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('privacy mode masks every amount, including the explanations', async () => {
    const user = userEvent.setup()
    localStorage.setItem(PRIVACY_STORAGE_KEY, '1')
    serve(payload())
    const { container } = renderOverview({ desktop: true })
    await screen.findByTestId('overview-income-year')
    await waitFor(() => {
      expect(screen.getAllByText('Martina Rossi').length).toBeGreaterThan(0)
    })
    expect(container.innerHTML).not.toMatch(/\d,\d{2}/)
    expect(screen.getAllByTestId('amount-mask').length).toBeGreaterThanOrEqual(30)
    // The sign of the profit/balance (icon and word) does not leak while hidden.
    const net = screen.getByTestId('overview-net-year')
    expect(within(net).queryByText('Perdita')).not.toBeInTheDocument()
    expect(
      within(screen.getByTestId('overview-personal-year')).queryByText('Disavanzo'),
    ).not.toBeInTheDocument()
    // An explanation popover masks its amounts too.
    await user.click(screen.getByTestId('overview-net-month-info'))
    const tip = await screen.findByTestId('info-tip-content')
    expect(tip.textContent).not.toMatch(/\d,\d{2}/)
    expect(within(tip).getAllByTestId('amount-mask').length).toBe(7)
  })

  it('explanations: the net profit steps open on click and close with Escape', async () => {
    const user = userEvent.setup()
    serve(payload())
    renderOverview({ desktop: true })
    const trigger = await screen.findByTestId('overview-net-month-info')
    expect(trigger).toHaveAccessibleName('Come si calcola: Utile netto reale — Mese')
    await user.click(trigger)
    const tip = await screen.findByRole('dialog', { name: /Come si calcola: Utile netto reale/ })
    expect(within(tip).getByText('Neri')).toBeVisible()
    expect(within(tip).getByText('uguale')).toBeInTheDocument()
    expect(tip).toHaveTextContent('7.777,00')
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByTestId('info-tip-content')).not.toBeInTheDocument()
    })
  })

  it('explanations: the Bianco column header and cells give the formula and the steps', async () => {
    const user = userEvent.setup()
    serve(payload())
    renderOverview({ desktop: true })
    await user.click(await screen.findByTestId('conversion-white-info'))
    let tip = await screen.findByTestId('info-tip-content')
    expect(tip).toHaveTextContent('Lordo × 4%')
    expect(tip).toHaveTextContent('(Lordo − Rivalsa INPS) × 78%')
    expect(tip).toHaveTextContent('26,07%')
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByTestId('info-tip-content')).not.toBeInTheDocument()
    })
    await user.click(within(screen.getByTestId('conversion-60000-card')).getByRole('button'))
    tip = await screen.findByTestId('info-tip-content')
    expect(tip).toHaveTextContent('Spese carta')
    expect(tip).toHaveTextContent('8,50')
    expect(tip).toHaveTextContent('433,76')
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
