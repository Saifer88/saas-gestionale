import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { routes } from '@/app/router'
import type { Overview } from '@/api/types'
import { server } from '@/mocks/node'
import { buildOverview } from '@/mocks/handlers/overview'
import { getDb, mutateDb } from '@/mocks/db'
import { seedIds } from '@/mocks/seed'
import { addDays, toLocalDate } from '@/lib/dates'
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
    netProfit: { month: breakdown(777_700), year: breakdown(-123_400), monthBreakEven: null },
    personal: {
      month: {
        personalExpensesCents: 5500,
        taxPaymentsCents: 0,
        balanceCents: 88_800,
        paidIncomeCents: 116_300,
        receivableCents: 4500,
      },
      year: {
        personalExpensesCents: 66_000,
        taxPaymentsCents: 7400,
        balanceCents: -99_900,
        paidIncomeCents: 303_500,
        receivableCents: 8500,
      },
    },
    bestClients: {
      month: [
        { clientId: seedIds.clients.martina, totalCents: 41_100 },
        { clientId: seedIds.clients.chiara, totalCents: 20_200 },
      ],
      year: [],
    },
    unpaidByClient: [
      {
        clientId: seedIds.clients.martina,
        clientName: 'Martina Rossi',
        sessionCount: 2,
        lessonCents: 9000,
        packageCount: 0,
        packageCents: 0,
        totalCents: 9000,
      },
    ],
    netMonthlyAverageCents: -15051,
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

function serve(data: Overview, seen?: URL[], seenUnpaid?: URL[]) {
  const { unpaidByClient, ...figures } = data
  server.use(
    http.get('*/api/overview', ({ request }) => {
      seen?.push(new URL(request.url))
      return HttpResponse.json(figures)
    }),
    http.get('*/api/overview/unpaid', ({ request }) => {
      seenUnpaid?.push(new URL(request.url))
      return HttpResponse.json(unpaidByClient)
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
      'Flusso di cassa',
      'Migliori clienti',
      'Da incassare',
    ]) {
      expect(screen.getByRole('heading', { name })).toBeVisible()
    }
    expect(within(income).queryByText('Previsti')).not.toBeInTheDocument()
    expect(screen.queryByTestId('overview-expenses-future')).not.toBeInTheDocument()
    // The appointments card and the weekly counters are gone.
    for (const id of ['overview-today', 'overview-tomorrow', 'overview-week']) {
      expect(screen.queryByTestId(id)).not.toBeInTheDocument()
    }
    expect(screen.queryByText('Oggi', { selector: 'h2' })).not.toBeInTheDocument()
    expect(screen.queryByText('Domani')).not.toBeInTheDocument()
    const expected = buildOverview(getDb(), new Date())
    await waitFor(() => {
      expect(
        within(screen.getByTestId('overview-unpaid')).queryAllByTestId('overview-unpaid-row'),
      ).toHaveLength(Math.min(3, expected.unpaidByClient.length))
    })
  })

  it('renders the figures of the payload', async () => {
    serve(payload())
    renderOverview({ desktop: true })
    await screen.findByTestId('overview-income')
    expect(screen.getByTestId('overview-income-month')).toHaveTextContent(/Mese.*340,00/)
    expect(screen.getByTestId('overview-expenses-month')).toHaveTextContent(/Mese.*220,00/)
    expect(screen.queryByTestId('overview-income-week')).not.toBeInTheDocument()
    expect(screen.queryByTestId('overview-expenses-week')).not.toBeInTheDocument()
    expect(screen.getByTestId('overview-income-year')).toHaveTextContent('5.600,00')
    expect(screen.getByTestId('overview-expenses-year')).toHaveTextContent('3.300,00')
    const month = screen.getByRole('figure', { name: 'Il mese in cifre' })
    const year = screen.getByRole('figure', { name: 'L’anno in cifre' })
    expect(month).toHaveTextContent('7.777,00')
    expect(month.nextElementSibling).toBe(year)
    expect(year).toHaveTextContent('1.234,00')
    expect(year).toHaveTextContent('Perdita')
    const average = screen.getByTestId('overview-monthly-average')
    expect(average).toHaveTextContent('Guadagno medio mensile netto')
    expect(average).toHaveTextContent('-151')
    expect(average).not.toHaveTextContent('150,51')
    expect(within(average).getByText('2026')).toBeVisible()
    expect(average).not.toHaveTextContent('Stima')
    expect(average).toAppearBefore(month)
    expect(screen.queryByText(/Nel riepilogo.*gli incassi coprono/)).not.toBeInTheDocument()
    expect(screen.getByTestId('overview-unpaid')).not.toHaveTextContent('7.777,00')
    expect(screen.queryByText('Utile netto reale')).not.toBeInTheDocument()
    expect(screen.getByTestId('overview-personal-month')).toHaveTextContent('888,00')
    expect(screen.getByTestId('overview-personal')).not.toHaveTextContent(
      /Spese personali|Tasse pagate|Da incassare/,
    )
    expect(screen.queryByRole('heading', { name: /Netto paga oraria/ })).not.toBeInTheDocument()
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
    expect(screen.getByTestId('overview-unpaid-row')).toHaveTextContent('2 lezioni')
    // Conversions have their own page (menu): neither on Panoramica nor in its header.
    expect(screen.queryByTestId('overview-conversions')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tabella delle conversioni' })).toBeNull()
  })

  it('shows the month break-even day top right, explained on tap', async () => {
    const user = userEvent.setup()
    const base = payload()
    serve({ ...base, netProfit: { ...base.netProfit, monthBreakEven: '2038-03-09' } })
    renderOverview()
    const flag = await screen.findByTestId('month-break-even')
    expect(flag).toHaveTextContent(/^9/)
    // The hue lives on the wrapper (the info button cannot take a style): green on day 9 of 31.
    expect(flag.parentElement?.style.getPropertyValue('--break-even-hue')).toBe('130')
    expect(flag).toHaveTextContent('9 marzo 2038')
    await user.click(flag)
    const tip = await screen.findByTestId('info-tip-content')
    expect(tip).toHaveTextContent('Il primo giorno in cui il netto del mese copre tutte le spese')
    expect(tip).not.toHaveTextContent('marzo')
  })

  it('explains the monthly average and shows when it is unavailable', async () => {
    const user = userEvent.setup()
    serve(payload({ netMonthlyAverageCents: null }))
    renderOverview()
    const average = await screen.findByTestId('overview-monthly-average')
    expect(average).toHaveTextContent('Non disponibile')
    await user.click(
      within(average).getByRole('button', { name: 'Informazioni: Guadagno medio mensile netto' }),
    )
    const tip = await screen.findByRole('dialog', {
      name: 'Quanto vedrei in busta paga se fossi un dipendente?',
    })
    expect(tip).toHaveTextContent('Netto annuo ÷ giorni di calendario')
    expect(tip).toHaveTextContent('Incassi e spese coprono lo stesso periodo')
    expect(tip).toHaveTextContent('Con tredicesima: Non disponibile')
  })

  it('shows the monthly equivalent over thirteen payments', async () => {
    const user = userEvent.setup()
    serve(payload())
    renderOverview()
    const average = await screen.findByTestId('overview-monthly-average')
    await user.click(
      within(average).getByRole('button', { name: 'Informazioni: Guadagno medio mensile netto' }),
    )
    const tip = await screen.findByRole('dialog', {
      name: 'Quanto vedrei in busta paga se fossi un dipendente?',
    })
    expect(tip).toHaveTextContent(/Con tredicesima:\s*-139/)
    expect(tip).not.toHaveTextContent('138,93')
  })

  it('links annual net expenses through today, independently of the selected month', async () => {
    const user = userEvent.setup()
    const today = toLocalDate(new Date())
    const year = today.slice(0, 4)
    serve(
      payload({
        period: {
          anchor: `${year}-01-01`,
          weekStart: `${year}-01-01`,
          monthStart: `${year}-01-01`,
          yearStart: `${year}-01-01`,
        },
      }),
    )
    renderOverview()
    const annual = await screen.findByRole('figure', { name: 'L’anno in cifre' })
    await user.click(within(annual).getByRole('button', { name: 'Spese' }))
    expect(within(annual).getByRole('link', { name: /Vedi i movimenti/ })).toHaveAttribute(
      'href',
      `/spese?mese=${year}-01&periodo=year&categoria=business&fino=${today}`,
    )
  })

  it('conversions: their own page converts a free amount; old sheet links redirect there', async () => {
    const user = userEvent.setup()
    serve(payload())
    const { router } = renderOverview({ path: '/panoramica?conversioni=1' })
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Conversioni' }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/conversioni')
    const sheet = await screen.findByTestId('overview-conversions')
    expect(within(sheet).getAllByTestId('conversion-row')).toHaveLength(1)
    expect(within(sheet).getByTestId('conversion-60000-white')).toHaveTextContent('442,26')
    await user.type(screen.getByLabelText('Altro importo (€)'), '600')
    // 600 € gross → 442,26 € white, 433,76 € card, 433,01 € Stripe (Swift golden values).
    expect(screen.getByTestId('conversion-custom-white')).toHaveTextContent('442,26')
    expect(screen.getByTestId('conversion-custom-card')).toHaveTextContent('433,76')
    expect(screen.getByTestId('conversion-custom-stripe')).toHaveTextContent('433,01')
  })

  it('changes the financial period without requesting the unpaid summary again', async () => {
    const user = userEvent.setup()
    const seen: URL[] = []
    const seenUnpaid: URL[] = []
    serve(payload(), seen, seenUnpaid)
    const { router } = renderOverview()
    await screen.findByTestId('overview-period')
    await screen.findByTestId('overview-unpaid-row')
    const currentMonth = screen.getByRole('button', { name: 'Mese corrente' })
    expect(currentMonth).toBeDisabled()
    expect(currentMonth.textContent).toBe('')
    expect(currentMonth.querySelector('svg')).toBeInTheDocument()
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
    expect(seen.every((url) => url.searchParams.get('includeUnpaid') === 'false')).toBe(true)
    expect(seenUnpaid.map((url) => url.search)).toEqual([''])
    expect(last?.searchParams.get('reference')).toBe(today)
    expect(last?.searchParams.get('anchor')?.slice(0, 7)).not.toBe(today?.slice(0, 7))
    await user.click(currentMonth)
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

  it('keeps only period figures busy and links the figures actually displayed', async () => {
    const user = userEvent.setup()
    serve(payload())
    renderOverview()
    const expenses = await screen.findByTestId('overview-expenses')
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    server.use(
      http.get('*/api/overview', async () => {
        await gate
        return HttpResponse.json(
          payload({
            period: {
              anchor: '2026-04-15',
              weekStart: '2026-04-13',
              monthStart: '2026-04-01',
              yearStart: '2026-01-01',
            },
          }),
        )
      }),
    )
    const busy = '[aria-busy="true"]'
    try {
      await user.click(screen.getByTestId('period-previous'))
      expect(expenses.closest(busy)).not.toBeNull()
      for (const id of ['overview-unpaid', 'overview-period']) {
        expect(screen.getByTestId(id).closest(`${busy}, [data-stale]`)).toBeNull()
      }
      expect(
        within(expenses).getByRole('link', { name: /Da gennaio a fine maggio 2026/ }),
      ).toHaveAttribute('href', '/spese?mese=2026-05&periodo=year&categoria=business')
    } finally {
      release()
    }
    const link = await within(expenses).findByRole('link', {
      name: /Da gennaio a fine aprile 2026/,
    })
    expect(expenses.closest(busy)).toBeNull()
    await user.click(link)
    expect(
      await screen.findByRole('heading', {
        name: 'Spese attività · Da gennaio a fine aprile 2026',
      }),
    ).toBeVisible()
  })

  it('shows the largest three debts but totals all clients, including when collapsed again', async () => {
    const user = userEvent.setup()
    const unpaidByClient = Object.values(seedIds.clients)
      .slice(0, 5)
      .map((clientId, index) => {
        const lessonCents = 5100 - index * 100
        return {
          clientId,
          clientName: `Cliente ${index + 1}`,
          sessionCount: 1,
          lessonCents,
          packageCount: 0,
          packageCents: 0,
          totalCents: lessonCents,
        }
      })
    serve(payload({ unpaidByClient }))
    renderOverview()
    const card = within(await screen.findByTestId('overview-unpaid'))
    expect(card.getByText('5 clienti')).toBeVisible()
    expect(card.getByText(/245\s*€/)).toBeVisible()
    expect(card.getAllByTestId('overview-unpaid-row')).toHaveLength(3)
    const toggle = card.getByRole('button', { name: /Mostra tutti/ })
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(card.getAllByTestId('overview-unpaid-row')).toHaveLength(5)
    await user.click(card.getByRole('button', { name: 'Mostra meno' }))
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(card.getAllByTestId('overview-unpaid-row')).toHaveLength(3)
  })

  it('links package-only debts to packages instead of opening the lesson settlement', async () => {
    mutateDb((db) => {
      const pkg = db.packages[0]
      if (!pkg) throw new Error('Missing package fixture')
      db.packages.push({
        ...pkg,
        id: 'unpaid-package',
        clientId: seedIds.clients.beatrice,
        priceCents: 35075,
        paid: false,
        inLegacyHistory: false,
      })
    })
    renderOverview({ desktop: true })
    const unpaid = await screen.findByTestId('overview-unpaid')
    const link = await within(unpaid).findByRole('link', { name: 'Beatrice Lombardi' })
    const row = link.closest('li')!
    expect(row).toHaveTextContent(/351\s*€/)
    expect(row).toHaveTextContent('1 pacchetto')
    expect(within(row).queryByTestId('overview-settle')).not.toBeInTheDocument()
    expect(
      within(row).getByRole('link', { name: /Gestisci pacchetti per Beatrice Lombardi/ }),
    ).toHaveAttribute('href', `/pacchetti?cliente=${seedIds.clients.beatrice}`)
  })

  it('settles only the exact lesson subtotal and leaves the package payable', async () => {
    const user = userEvent.setup()
    const clientId = mutateDb((db) => {
      const due = buildOverview(db, new Date()).unpaidByClient[0]!
      const pkg = db.packages[0]!
      db.packages.push({
        ...pkg,
        id: 'mixed-package',
        clientId: due.clientId,
        priceCents: 45000,
        paid: false,
      })
      const lesson = db.participants.find(
        (p) =>
          p.clientId === due.clientId &&
          !p.paid &&
          !p.packageId &&
          db.sessions.some((s) => s.id === p.sessionId && s.status === 'COMPLETED'),
      )!
      lesson.priceCents += 23
      return due.clientId
    })
    renderOverview({ desktop: true })
    const unpaid = await screen.findByTestId('overview-unpaid')
    const first = within(unpaid).getAllByTestId('overview-unpaid-row')[0]!
    const action = within(first).getByRole('button', { name: /^Dettagli/ })
    expect(within(first).getByRole('link', { name: /Gestisci pacchetti/ })).toHaveAttribute(
      'href',
      `/pacchetti?cliente=${clientId}`,
    )
    await user.click(action)
    const dialog = await screen.findByRole('dialog', { name: /^Resoconto di / })
    expect(await within(dialog).findAllByTestId('settle-lesson')).not.toHaveLength(0)
    expect(within(dialog).getByTestId('settle-confirm')).toHaveTextContent(/,23\s*€/)
    await user.click(within(dialog).getByTestId('settle-confirm'))
    await waitFor(() => {
      expect(within(first).queryByTestId('overview-settle')).not.toBeInTheDocument()
    })
    expect(first).toHaveTextContent(/450\s*€/)
    expect(within(first).getByRole('link', { name: /Gestisci pacchetti/ })).toBeVisible()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('settlement summary: date first, confirm at the bottom, WhatsApp with real prices while hidden', async () => {
    const user = userEvent.setup()
    localStorage.setItem(PRIVACY_STORAGE_KEY, '1')
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    try {
      renderOverview({ desktop: true })
      const action = (await screen.findAllByTestId('overview-settle'))[0]!
      await user.click(action)
      const dialog = await screen.findByRole('dialog', { name: /^Resoconto di / })
      const lessons = await within(dialog).findAllByTestId('settle-lesson')
      // Date and time lead the row, the service is secondary.
      const lead = lessons[0]!.querySelector('span > span')!
      expect(lead).toHaveClass('font-semibold')
      expect(lead.textContent).toMatch(/\d{1,2} \w{3} \d{4}, \d{2}:\d{2}/)
      // "Conferma incasso" sits in the bottom bar, after the list.
      const confirm = within(dialog).getByTestId('settle-confirm')
      expect(
        lessons.at(-1)!.compareDocumentPosition(confirm) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      const whatsapp = await within(dialog).findByRole('button', {
        name: /^Invia il resoconto su WhatsApp a /,
      })
      // Prominent: a labelled button in the bottom bar, next to the confirmation.
      expect(whatsapp).toHaveTextContent('Invia resoconto')
      expect(whatsapp.parentElement).toBe(confirm.parentElement)
      // No amount in the page (not even in a link) while hidden.
      expect(dialog.innerHTML).not.toMatch(/\d,\d{2}/)
      await user.click(whatsapp)
      const url = new URL(String(open.mock.calls[0]?.[0]))
      expect(url.hostname).toBe('wa.me')
      const text = url.searchParams.get('text') ?? ''
      expect(text).toMatch(/^Ciao .*, ecco le lezioni ancora da saldare:/)
      expect(text.split('\n').filter((line) => line.startsWith('• '))).toHaveLength(lessons.length)
      expect(text).toMatch(/• \d{1,2} \w{3} \d{4}, \d{2}:\d{2}: [\d.]+,\d{2}\s€/)
      expect(text).toMatch(/Totale: [\d.]+,\d{2}\s€$/)
    } finally {
      open.mockRestore()
    }
  })

  it('keeps the conversion table readable while amounts are hidden', async () => {
    localStorage.setItem(PRIVACY_STORAGE_KEY, '1')
    serve(payload())
    renderOverview({ path: '/conversioni' })
    const sheet = await screen.findByTestId('overview-conversions')
    expect(within(sheet).getByTestId('conversion-60000-white')).toHaveTextContent('442,26')
    expect(within(sheet).queryByTestId('amount-mask')).not.toBeInTheDocument()
  })

  it('loads renewal packages once and only fetches service names on opening settlement', async () => {
    const user = userEvent.setup()
    const paths: string[] = []
    const record = ({ request }: { request: Request }) => {
      const path = new URL(request.url).pathname
      if (['/api/services', '/api/courses', '/api/packages'].includes(path)) paths.push(path)
    }
    server.events.on('request:start', record)
    try {
      renderOverview()
      const action = (await screen.findAllByTestId('overview-settle'))[0]!
      await waitFor(() => expect(action).not.toHaveAccessibleName(/Cliente non disponibile/i))
      expect(paths).toEqual(['/api/packages'])
      await user.click(action)
      expect((await screen.findAllByTestId('settle-lesson')).length).toBeGreaterThan(0)
      await waitFor(() => expect(paths).toEqual(['/api/packages', '/api/services']))
    } finally {
      server.events.removeListener('request:start', record)
    }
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
    const net = screen.getByRole('figure', { name: 'L’anno in cifre' })
    expect(within(net).getAllByTestId('amount-mask')).toHaveLength(4)
    expect(
      within(screen.getByTestId('overview-monthly-average')).getByTestId('amount-mask'),
    ).toBeVisible()
    await user.click(
      within(screen.getByTestId('overview-monthly-average')).getByRole('button', {
        name: 'Informazioni: Guadagno medio mensile netto',
      }),
    )
    const averageTip = await screen.findByRole('dialog', {
      name: 'Quanto vedrei in busta paga se fossi un dipendente?',
    })
    expect(within(averageTip).getByTestId('amount-mask')).toBeVisible()
    expect(averageTip).not.toHaveTextContent('-139')
    await user.keyboard('{Escape}')
    // The sign of the profit/balance (icon and word) does not leak while hidden.
    expect(net).not.toHaveTextContent('Perdita')
    expect(
      within(screen.getByTestId('overview-personal-year')).queryByText('Disavanzo'),
    ).not.toBeInTheDocument()
    // An explanation popover masks its amounts too.
    await user.click(screen.getByTestId('overview-net-month-info'))
    const tip = await screen.findByTestId('info-tip-content')
    expect(tip.textContent).not.toMatch(/\d,\d{2}/)
    expect(within(tip).getAllByTestId('amount-mask').length).toBe(7)
    await user.keyboard('{Escape}')
    await user.click(
      screen.getByRole('button', { name: 'Come si calcola: Saldo di cassa dell’anno' }),
    )
    const cashFlow = await screen.findByRole('dialog', {
      name: 'Come si calcola: Saldo di cassa dell’anno',
    })
    expect(within(cashFlow).getAllByTestId('amount-mask')).toHaveLength(5)
    expect(cashFlow).not.toHaveTextContent(/\d,\d{2}/)
  })

  it.each([
    { period: 'del mese', amounts: ['1.163,00', '220,00', '55,00', '0,00', '888,00'] },
    { period: 'dell’anno', amounts: ['3.035,00', '3.300,00', '660,00', '74,00', '-999,00'] },
  ])(
    'explains the cash balance $period without including outstanding amounts',
    async ({ period, amounts }) => {
      const user = userEvent.setup()
      serve(payload())
      renderOverview()
      const name = `Come si calcola: Saldo di cassa ${period}`
      await user.click(await screen.findByRole('button', { name }))
      const dialog = await screen.findByRole('dialog', { name })
      const rows = within(dialog).getAllByRole('row').slice(1)
      const labels = [
        'Incassi pagati',
        'Spese operative',
        'Spese personali',
        'Tasse pagate',
        'Bilancio personale',
      ]
      expect(rows).toHaveLength(labels.length)
      for (const [index, row] of rows.entries()) {
        expect(within(row).getByRole('rowheader')).toHaveTextContent(labels[index]!)
        expect(within(row).getAllByRole('cell')[1]).toHaveTextContent(amounts[index]!)
      }
    },
  )

  it('explanations: the net profit steps open on click and close with Escape', async () => {
    const user = userEvent.setup()
    serve(payload())
    renderOverview({ desktop: true })
    const trigger = await screen.findByTestId('overview-net-month-info')
    expect(trigger).toHaveAccessibleName('Come si calcola: Netto del mese')
    await user.click(trigger)
    const tip = await screen.findByRole('dialog', { name: 'Come si calcola: Netto del mese' })
    expect(within(tip).getByText('Neri')).toBeVisible()
    expect(within(tip).getByText('uguale')).toBeInTheDocument()
    expect(tip).toHaveTextContent('7.777,00')
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByTestId('info-tip-content')).not.toBeInTheDocument()
    })
    await user.click(screen.getByTestId('overview-net-year-info'))
    const annualTip = await screen.findByRole('dialog', {
      name: 'Come si calcola: Netto dell’anno',
    })
    expect(annualTip).toHaveTextContent('1.234,00')
  })

  it('explanations: the Bianco column header and cells give the formula and the steps', async () => {
    const user = userEvent.setup()
    serve(payload())
    renderOverview({ desktop: true, path: '/conversioni' })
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

  it('shows only active lesson packages and separates completed, booked and free credits regardless of selected month', async () => {
    const now = new Date()
    const expiry = (days: number) => `${toLocalDate(addDays(now, days))}T23:59:59`
    const base = {
      ...getDb().packages[0]!,
      purchasedOn: expiry(-14),
      kind: 'LESSONS',
      capacity: 2,
      usedCredits: 1,
      bookedCredits: 1,
      expiresOn: null,
    }
    server.use(
      http.get('*/api/packages', () =>
        HttpResponse.json([
          { ...base, id: 'last' },
          { ...base, id: 'two', usedCredits: 0 },
          { ...base, id: 'spent', usedCredits: 2 },
          { ...base, id: 'future', purchasedOn: expiry(1) },
          { ...base, id: 'expired', expiresOn: expiry(-1) },
          ...[-1, 0, 7, 8].map((days) => ({
            ...base,
            id: `time-${days}`,
            kind: 'TIME',
            expiresOn: expiry(days),
          })),
        ]),
      ),
    )
    renderOverview({ path: '/panoramica?mese=-1' })
    const region = await screen.findByRole('region', { name: 'Pacchetti attivi' })
    const links = await within(region).findAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/pacchetti/last',
      '/pacchetti/two',
    ])
    expect(links[0]).toHaveTextContent('1 completata1 prenotata')
    expect(links[0]).not.toHaveTextContent('disponibil')
    expect(links[1]).toHaveTextContent('1 prenotata1 disponibile')
    expect(within(links[1]!).getByTestId('package-usage').querySelectorAll('[data-slot]')).toHaveLength(2)
    // Both packages belong to one client: the name once, as the heading of the group.
    const group = within(region).getByRole('heading', { level: 3 })
    expect(within(region).getAllByText(group.textContent)).toHaveLength(1)
    expect(within(region).getByRole('list', { name: group.textContent })).toContainElement(
      links[1]!,
    )
  })

  it('divides income into selectable net, costs and taxes without counting income twice', async () => {
    serve(
      payload({
        income: { ...payload().income, monthCents: 50000 },
        expenses: { ...payload().expenses, monthCents: 25000 },
        netProfit: {
          month: { ...breakdown(15000), rivalsaCents: 1000, inpsCents: 2000, taxCents: 7000 },
          year: breakdown(0),
          monthBreakEven: null,
        },
      }),
    )
    renderOverview()
    const bar = within(await screen.findByTestId('month-composition'))
    expect(bar.getByRole('button', { name: 'Netto' })).toHaveStyle({ width: '30%' })
    expect(bar.getByRole('button', { name: 'Spese' })).toHaveStyle({ width: '50%' })
    const taxes = bar.getByRole('button', { name: 'Tasse' })
    expect(taxes).toHaveStyle({ width: '20%' })
    await userEvent.click(taxes)
    expect(taxes).toHaveAttribute('aria-pressed', 'true')
    const explanation = 'Rivalsa INPS, imposte e contributi INPS del mese.'
    expect(screen.queryByText(explanation)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Informazioni: Il mese in cifre' }))
    const tip = await screen.findByRole('dialog', { name: 'Quanto rende la mia attività' })
    expect(within(tip).getByText(explanation)).toBeVisible()
  })

  it('shows uncovered costs rather than a negative segment when income is zero', async () => {
    serve(
      payload({
        income: { ...payload().income, monthCents: 0 },
        expenses: { ...payload().expenses, monthCents: 2500 },
        netProfit: {
          month: { ...breakdown(-2500), rivalsaCents: 0, inpsCents: 0, taxCents: 0 },
          year: breakdown(0),
          monthBreakEven: null,
        },
      }),
    )
    renderOverview()
    const bar = within(await screen.findByTestId('month-composition'))
    expect(bar.getByRole('button', { name: 'Spese' })).toHaveStyle({ width: '100%' })
    expect(bar.queryByRole('button', { name: 'Netto' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Informazioni: Il mese in cifre' }))
    expect(screen.getByText(/La parte tratteggiata/)).toBeVisible()
  })

  it('keeps the cash-flow explanation behind a keyboard-accessible info button', async () => {
    const user = userEvent.setup()
    renderOverview()
    const trigger = await screen.findByRole('button', { name: 'Informazioni: Flusso di cassa' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/Le imposte stimate non contano/)).not.toBeInTheDocument()
    act(() => trigger.focus())
    await user.keyboard('{Enter}')
    const tip = await screen.findByRole('dialog', { name: 'Come cambia il mio conto' })
    expect(tip).toHaveTextContent('Le imposte stimate non contano.')
    await user.keyboard('{Escape}')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveFocus()
  })
})
