/**
 * `OverviewResource`: the Panoramica payload derived from the mock database, with the rules
 * of the backend `OverviewService` / `OverviewFinanceService`: income = completed single lessons
 * + purchased packages (split black/white), expenses with monthly recurrences (year capped at the
 * end of the anchor month), annual net through the reference date, conversions, personal
 * balance, best clients (max 3), net hourly rate, unpaid completed single lessons per client.
 * Week Monday–Sunday; periods half-open; `anchor` selects the month, `reference` is "today".
 */
import { http, HttpResponse } from 'msw'
import { differenceInCalendarDays } from 'date-fns'
import type { OverviewFigures } from '@/api/overview'
import type { ClientRanking, ConversionParams, Expense, Overview, TaxBreakdown } from '@/api/types'
import { fullName } from '@/features/clients/domain/search'
import { transactionFee, whiteSteps } from '@/features/overview/domain/conversions'
import { parseLocalDate, startOfDayLocal, startOfWeekMonday, toLocalDate } from '@/lib/dates'
import { getDb, type MockDb } from '../db'
import { wall } from '../derive'
import { feeParams, receiptExpenses } from '../receiptExpenses'
import { API, apiError, latency, requireAuth } from './utils'

/** `gestionale.overview.tax.*` defaults (basis points / cents). */
export const MOCK_TAX_PARAMS: ConversionParams = {
  rivalsaBps: 400,
  coefficientBps: 7800,
  inpsRateBps: 2607,
  taxRateBps: 500,
  ...feeParams,
}

const CONVERSION_GROSS = [60_000, 45_000, 6_000, 4_000]
const BEST_CLIENTS = 3

const at = (year: number, month: number, day = 1) => new Date(year, month, day)

interface Income {
  at: number
  cents: number
  black: boolean
  paid: boolean
  earned: boolean
}

/** Single lessons by session start and packages by purchase date. */
function incomes(db: MockDb): Income[] {
  const sessions = new Map(db.sessions.map((s) => [s.id, s]))
  const result: Income[] = []
  for (const p of db.participants) {
    const session = sessions.get(p.sessionId)
    if (session && p.packageId === null) {
      result.push({
        at: wall(session.startDate),
        cents: p.priceCents,
        black: p.black,
        paid: p.paid,
        earned: session.status === 'COMPLETED',
      })
    }
  }
  for (const pkg of db.packages) {
    result.push({
      at: wall(pkg.purchasedOn),
      cents: pkg.priceCents,
      black: pkg.black,
      paid: pkg.paid,
      earned: true,
    })
  }
  return result
}

function sumIncome(items: Income[], from: Date, to: Date, black?: boolean): number {
  const start = wall(from)
  const end = wall(to)
  return items
    .filter((i) => i.at >= start && i.at < end && (black === undefined || i.black === black))
    .reduce((sum, i) => sum + i.cents, 0)
}

/** `ExpenseTotals.occurrences`: one-time by date; monthly on each 1st in `[from, to)`. */
function occurrences(expense: Expense, from: Date, to: Date): number {
  const start = wall(from)
  const end = wall(to)
  if (expense.kind !== 'RECURRING') {
    const date = wall(expense.date)
    return date >= start && date < end ? 1 : 0
  }
  const first = parseLocalDate(expense.date.slice(0, 10)) ?? new Date(0)
  const endDate = expense.endDate ? wall(parseLocalDate(expense.endDate) ?? new Date(0)) : null
  let year = first.getFullYear()
  let month = first.getMonth()
  const fromMonth = at(from.getFullYear(), from.getMonth())
  if (at(year, month) < fromMonth) {
    year = fromMonth.getFullYear()
    month = fromMonth.getMonth()
  }
  let count = 0
  for (;;) {
    const cursor = wall(at(year, month))
    if (cursor >= end) break
    if (endDate !== null && cursor > endDate) break
    if (cursor >= start) count++
    month++
    if (month > 11) {
      month = 0
      year++
    }
  }
  return count
}

function expenseTotal(expenses: Expense[], from: Date, to: Date, personal: boolean): number {
  return expenses
    .filter((e) => !e.taxPayment && e.personal === personal)
    .reduce((sum, e) => sum + e.amountCents * occurrences(e, from, to), 0)
}

function taxPaymentTotal(expenses: Expense[], from: Date, to: Date): number {
  return expenses
    .filter((e) => e.taxPayment)
    .reduce((sum, e) => sum + e.amountCents * occurrences(e, from, to), 0)
}

/** `OverviewTaxCalculator.breakdown`: net = black + (white − rivalsa) − inps − tax − expenses. */
function breakdown(black: number, white: number, expenses: number): TaxBreakdown {
  const steps = whiteSteps(Math.max(white, 0), MOCK_TAX_PARAMS)
  return {
    blackCents: black,
    whiteCents: white,
    rivalsaCents: white - (steps.gross - steps.rivalsa),
    inpsCents: steps.inps,
    taxCents: steps.tax,
    expensesCents: expenses,
    netCents: black + steps.result - expenses,
  }
}

interface Revenue {
  clientId: string
  at: number
  cents: number
}

function ranking(db: MockDb, revenues: Revenue[], from: Date, to: Date): ClientRanking[] {
  const start = wall(from)
  const end = wall(to)
  const names = new Map(db.clients.map((c) => [c.id, `${c.lastName} ${c.firstName}`.toLowerCase()]))
  const totals = new Map<string, number>()
  for (const r of revenues) {
    if (r.at >= start && r.at < end) totals.set(r.clientId, (totals.get(r.clientId) ?? 0) + r.cents)
  }
  return [...totals.entries()]
    .filter(([, total]) => total > 0)
    .sort(
      ([ida, a], [idb, b]) =>
        b - a ||
        (names.get(ida) ?? '').localeCompare(names.get(idb) ?? '') ||
        ida.localeCompare(idb),
    )
    .slice(0, BEST_CLIENTS)
    .map(([clientId, totalCents]) => ({ clientId, totalCents }))
}

function revenuesOf(db: MockDb): Revenue[] {
  const counted = new Map(
    db.sessions
      .filter((s) => s.status === 'PLANNED' || s.status === 'COMPLETED')
      .map((s) => [s.id, s]),
  )
  const result: Revenue[] = []
  for (const p of db.participants) {
    const session = counted.get(p.sessionId)
    if (session && p.packageId === null) {
      result.push({ clientId: p.clientId, at: wall(session.startDate), cents: p.priceCents })
    }
  }
  for (const pkg of db.packages) {
    result.push({ clientId: pkg.clientId, at: wall(pkg.purchasedOn), cents: pkg.priceCents })
  }
  return result
}

/** Net hourly rate in cents (half-up) over all completed sessions, `null` without hours. */
function netHourly(db: MockDb): number | null {
  const packages = new Map(db.packages.map((p) => [p.id, p]))
  let cents = 0
  let minutes = 0
  for (const session of db.sessions.filter((s) => s.status === 'COMPLETED')) {
    if (session.durationMinutes <= 0) continue
    let sessionCents = 0
    for (const p of db.participants.filter((row) => row.sessionId === session.id)) {
      if (p.packageId === null) {
        if (p.priceCents > 0) sessionCents += p.priceCents
      } else {
        const pkg = packages.get(p.packageId)
        if (pkg?.kind === 'LESSONS' && pkg.capacity > 0 && pkg.priceCents > 0) {
          sessionCents += Math.trunc(pkg.priceCents / pkg.capacity)
        }
      }
    }
    if (sessionCents > 0) {
      cents += sessionCents
      minutes += session.durationMinutes
    }
  }
  return minutes > 0 ? Math.floor((cents * 60) / minutes + 0.5) : null
}

function forecast(db: MockDb, day: Date): number {
  const planned = new Set(
    db.sessions
      .filter((s) => s.status === 'PLANNED' && wall(s.startDate) >= wall(day))
      .map((s) => s.id),
  )
  return db.participants
    .filter((p) => planned.has(p.sessionId) && p.packageId === null)
    .reduce((sum, p) => sum + p.priceCents, 0)
}

function unpaidByClient(db: MockDb): Overview['unpaidByClient'] {
  const completed = new Set(db.sessions.filter((s) => s.status === 'COMPLETED').map((s) => s.id))
  const names = new Map(db.clients.map((c) => [c.id, `${c.lastName} ${c.firstName}`.toLowerCase()]))
  const displayNames = new Map(db.clients.map((client) => [client.id, fullName(client)]))
  const empty = () => ({
    sessions: new Set<string>(),
    lessonCents: 0,
    packageCount: 0,
    packageCents: 0,
  })
  const unpaid = new Map<string, ReturnType<typeof empty>>()
  for (const p of db.participants) {
    if (!completed.has(p.sessionId) || p.packageId !== null || p.paid || p.priceCents <= 0) continue
    const entry = unpaid.get(p.clientId) ?? empty()
    entry.sessions.add(p.sessionId)
    entry.lessonCents += p.priceCents
    unpaid.set(p.clientId, entry)
  }
  for (const pkg of db.packages) {
    if (pkg.paid || pkg.priceCents <= 0) continue
    const entry = unpaid.get(pkg.clientId) ?? empty()
    entry.packageCount++
    entry.packageCents += pkg.priceCents
    unpaid.set(pkg.clientId, entry)
  }
  return [...unpaid.entries()]
    .map(([clientId, { sessions, lessonCents, packageCount, packageCents }]) => ({
      clientId,
      clientName: displayNames.get(clientId) ?? null,
      sessionCount: sessions.size,
      lessonCents,
      packageCount,
      packageCents,
      totalCents: lessonCents + packageCents,
    }))
    .sort(
      (a, b) =>
        b.totalCents - a.totalCents ||
        (names.get(a.clientId) ?? '').localeCompare(names.get(b.clientId) ?? '') ||
        a.clientId.localeCompare(b.clientId),
    )
}

/** The overview of `reference` (a local day) with the periods of the month of `anchor`. */
export function buildOverview(db: MockDb, reference: Date, anchor: Date = reference): Overview {
  return { ...buildOverviewFigures(db, reference, anchor), unpaidByClient: unpaidByClient(db) }
}

function buildOverviewFigures(db: MockDb, reference: Date, anchor: Date): OverviewFigures {
  const today = startOfDayLocal(reference)
  const day = startOfDayLocal(anchor)
  const weekStart = startOfWeekMonday(day)
  const weekEnd = at(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 7)
  const monthStart = at(day.getFullYear(), day.getMonth())
  const monthEnd = at(day.getFullYear(), day.getMonth() + 1)
  const yearStart = at(day.getFullYear(), 0)
  const yearEnd = at(day.getFullYear() + 1, 0)
  const yearNetEnd =
    today < yearStart
      ? yearStart
      : today < yearEnd
        ? at(today.getFullYear(), today.getMonth(), today.getDate() + 1)
        : yearEnd

  const events = incomes(db)
  const items = events.filter((item) => item.earned)
  const expenses = receiptExpenses(db)
  const expenseCounters = {
    weekCents: expenseTotal(expenses, weekStart, weekEnd, false),
    monthCents: expenseTotal(expenses, monthStart, monthEnd, false),
    yearCents: expenseTotal(expenses, yearStart, monthEnd, false),
    futureCents: expenseTotal(expenses, monthEnd, yearEnd, false),
  }
  const monthNet = breakdown(
    sumIncome(items, monthStart, monthEnd, true),
    sumIncome(items, monthStart, monthEnd, false),
    expenseCounters.monthCents,
  )
  const yearNet = breakdown(
    sumIncome(items, yearStart, yearNetEnd, true),
    sumIncome(items, yearStart, yearNetEnd, false),
    expenseTotal(expenses, yearStart, yearNetEnd, false),
  )
  const paid = events.filter((item) => item.paid)
  const unpaid = items.filter((item) => !item.paid && item.cents > 0)
  function cashFlow(from: Date, operating: number) {
    const personalExpensesCents = expenseTotal(expenses, from, monthEnd, true)
    const taxPaymentsCents = taxPaymentTotal(expenses, from, monthEnd)
    const paidIncomeCents = sumIncome(paid, from, monthEnd)
    return {
      personalExpensesCents,
      taxPaymentsCents,
      paidIncomeCents,
      receivableCents: sumIncome(unpaid, from, monthEnd),
      balanceCents: paidIncomeCents - operating - personalExpensesCents - taxPaymentsCents,
    }
  }
  const revenues = revenuesOf(db)
  const end = today < yearEnd ? today : at(day.getFullYear(), 11, 31)
  const endDate = toLocalDate(end)
  const firstSession = db.sessions
    .filter(
      (session) => session.status !== 'CANCELLED' && session.startDate.slice(0, 10) <= endDate,
    )
    .map((session) => session.startDate.slice(0, 10))
    .sort()[0]
  const first = firstSession ? parseLocalDate(firstSession) : null
  const start = first && first > yearStart ? first : yearStart
  const days = differenceInCalendarDays(end, start) + 1
  const average = days > 0 && first ? (yearNet.netCents * 30.44) / days : null

  return {
    period: {
      anchor: toLocalDate(day),
      weekStart: toLocalDate(weekStart),
      monthStart: toLocalDate(monthStart),
      yearStart: toLocalDate(yearStart),
    },
    income: {
      weekCents: sumIncome(items, weekStart, weekEnd),
      monthCents: sumIncome(items, monthStart, monthEnd),
      yearCents: sumIncome(items, yearStart, yearEnd),
      forecastCents: forecast(db, today),
    },
    expenses: expenseCounters,
    netProfit: { month: monthNet, year: yearNet },
    personal: {
      month: cashFlow(monthStart, expenseCounters.monthCents),
      year: cashFlow(yearStart, expenseCounters.yearCents),
    },
    bestClients: {
      month: ranking(db, revenues, monthStart, monthEnd),
      year: ranking(db, revenues, yearStart, yearEnd),
    },
    netHourlyCents: netHourly(db),
    netMonthlyAverageCents:
      average === null ? null : Math.sign(average) * Math.round(Math.abs(average)),
    conversions: {
      params: MOCK_TAX_PARAMS,
      rows: CONVERSION_GROSS.map((gross) => {
        const steps = whiteSteps(gross, MOCK_TAX_PARAMS)
        const fee = (bps: number, fixed: number) => transactionFee(gross, bps, fixed)
        return {
          grossCents: gross,
          cashCents: gross,
          whiteCents: steps.result,
          cardCents:
            steps.result - fee(MOCK_TAX_PARAMS.cardFeeBps, MOCK_TAX_PARAMS.cardFeeFixedCents),
          stripeCents:
            steps.result - fee(MOCK_TAX_PARAMS.stripeFeeBps, MOCK_TAX_PARAMS.stripeFeeFixedCents),
        }
      }),
    },
  }
}

export const overviewHandlers = [
  http.get(`${API}/overview`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const params = new URL(request.url).searchParams
    const rawReference = params.get('reference')
    const rawAnchor = params.get('anchor')
    const reference = rawReference === null ? new Date() : parseLocalDate(rawReference)
    const anchor = rawAnchor === null ? reference : parseLocalDate(rawAnchor)
    if (!reference || !anchor) return apiError(400, 'Bad Request', 'Parametri non validi.')
    const db = getDb()
    return HttpResponse.json(
      params.get('includeUnpaid') === 'false'
        ? buildOverviewFigures(db, reference, anchor)
        : buildOverview(db, reference, anchor),
    )
  }),
  http.get(`${API}/overview/unpaid`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    return HttpResponse.json(unpaidByClient(getDb()))
  }),
]
