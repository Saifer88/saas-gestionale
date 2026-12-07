/**
 * Expense totals over a period: port of Swift `ExpenseReports`
 * (paola_gestionale/Sources/PaolaCore/ExpenseReports.swift).
 *
 * - ONE_TIME expenses count when `from ≤ date < to`.
 * - RECURRING expenses count once for every first-of-month inside `[from, to)`, starting
 *   from the first day of the month of their `date`, and (when `endDate` is set) only while
 *   that first-of-month is `<= endDate`. No `endDate` ("mai") counts up to the window end.
 * - Personal expenses are excluded from the business total ({@link total}) and summed apart
 *   ({@link totalPersonal}); tax payments are tracked separately and excluded from both.
 *
 * Dates are wire `LocalDateTime` strings, read as local time.
 */
import type { Expense } from '@/api/types'
import { parseLocalDateTime } from '@/lib/dates'

export type ExpenseLike = Pick<
  Expense,
  'date' | 'amountCents' | 'kind' | 'personal' | 'taxPayment'
> & {
  endDate?: string | null
}

/** Half-open interval `[from, to)`. */
export interface DateWindow {
  from: Date
  to: Date
}

const monthStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1)
const addMonths = (date: Date, months: number) =>
  new Date(date.getFullYear(), date.getMonth() + months, 1)

/** The current calendar month: `[first of month, first of next month)`. */
export function currentMonthWindow(now: Date = new Date()): DateWindow {
  const from = monthStart(now)
  return { from, to: addMonths(from, 1) }
}

/**
 * The current year up to the end of the current month (Swift: `min(year.end, month.end)`):
 * future months of the year are not counted.
 */
export function yearToDateWindow(now: Date = new Date()): DateWindow {
  return { from: new Date(now.getFullYear(), 0, 1), to: currentMonthWindow(now).to }
}

/**
 * First-of-month occurrences of a recurring expense inside `[from, to)`, never before the
 * month of the expense date.
 */
export function recurringOccurrences(
  expense: Pick<Expense, 'date'> & { endDate?: string | null },
  from: Date,
  to: Date,
): number {
  if (to <= from) return 0
  const date = parseLocalDateTime(expense.date)
  if (!date) return 0
  const expenseMonth = monthStart(date)
  const fromMonth = monthStart(from)
  let cursor = expenseMonth > fromMonth ? expenseMonth : fromMonth
  const end = expense.endDate
    ? parseLocalDateTime(`${expense.endDate.slice(0, 10)}T23:59:59`)
    : null
  let count = 0
  while (cursor < to && (!end || cursor <= end)) {
    if (cursor >= from) count += 1
    cursor = addMonths(cursor, 1)
  }
  return count
}

export function occurrences(expense: ExpenseLike, from: Date, to: Date): number {
  if (expense.kind === 'RECURRING') return recurringOccurrences(expense, from, to)
  const date = parseLocalDateTime(expense.date)
  return date && date >= from && date < to ? 1 : 0
}

export function expenseCategory(expense: ExpenseLike): keyof ExpenseSummary {
  return expense.taxPayment ? 'taxPayments' : expense.personal ? 'personal' : 'business'
}

function sum(expenses: readonly ExpenseLike[], from: Date, to: Date): number {
  return expenses.reduce((cents, e) => cents + e.amountCents * occurrences(e, from, to), 0)
}

/** Business expenses (personal excluded) in `[from, to)`, in cents. */
export function total(expenses: readonly ExpenseLike[], from: Date, to: Date): number {
  return sum(
    expenses.filter((expense) => expenseCategory(expense) === 'business'),
    from,
    to,
  )
}

/** Personal expenses only in `[from, to)`, in cents. */
export function totalPersonal(expenses: readonly ExpenseLike[], from: Date, to: Date): number {
  return sum(
    expenses.filter((expense) => expenseCategory(expense) === 'personal'),
    from,
    to,
  )
}

/** Tax payments actually recorded in `[from, to)`, in cents. */
export function totalTaxPayments(expenses: readonly ExpenseLike[], from: Date, to: Date): number {
  return sum(
    expenses.filter((expense) => expenseCategory(expense) === 'taxPayments'),
    from,
    to,
  )
}

export interface ExpenseSummary {
  business: { month: number; year: number }
  personal: { month: number; year: number }
  taxPayments: { month: number; year: number }
}

/** Month and year-to-date totals, business, personal and paid taxes (the Spese totals card). */
export function summarize(
  expenses: readonly ExpenseLike[],
  now: Date = new Date(),
): ExpenseSummary {
  const month = currentMonthWindow(now)
  const year = yearToDateWindow(now)
  return {
    business: {
      month: total(expenses, month.from, month.to),
      year: total(expenses, year.from, year.to),
    },
    personal: {
      month: totalPersonal(expenses, month.from, month.to),
      year: totalPersonal(expenses, year.from, year.to),
    },
    taxPayments: {
      month: totalTaxPayments(expenses, month.from, month.to),
      year: totalTaxPayments(expenses, year.from, year.to),
    },
  }
}
