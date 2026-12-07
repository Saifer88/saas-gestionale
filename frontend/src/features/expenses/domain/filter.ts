import { parseLocalDateTime } from '@/lib/dates'
import type { ExpenseSummary } from './totals'

export type ExpensePeriod = 'month' | 'year'

export function expenseDetailsUrl(
  month: string,
  period: ExpensePeriod,
  category: keyof ExpenseSummary,
) {
  return `/spese?${new URLSearchParams({ mese: month, periodo: period, categoria: category })}`
}

export function readExpenseFilter(params: URLSearchParams) {
  const month = params.get('mese')
  const period = params.get('periodo')
  const category = params.get('categoria')
  if (
    !month ||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
    (period !== 'month' && period !== 'year') ||
    (category !== 'business' && category !== 'personal' && category !== 'taxPayments')
  )
    return null
  const anchor = parseLocalDateTime(`${month}-01`)
  return anchor ? ({ anchor, period, category } as const) : null
}
