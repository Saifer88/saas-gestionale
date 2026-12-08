import { parseLocalDate, parseLocalDateTime } from '@/lib/dates'
import type { ExpenseSummary } from './totals'

export type ExpensePeriod = 'month' | 'year'

export function expenseDetailsUrl(
  month: string,
  period: ExpensePeriod,
  category: keyof ExpenseSummary,
  through?: string,
) {
  const params = new URLSearchParams({ mese: month, periodo: period, categoria: category })
  if (through) params.set('fino', through)
  return `/spese?${params}`
}

export function readExpenseFilter(params: URLSearchParams) {
  const month = params.get('mese')
  const period = params.get('periodo')
  const category = params.get('categoria')
  const rawThrough = params.get('fino')
  if (
    !month ||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
    (period !== 'month' && period !== 'year') ||
    (category !== 'business' && category !== 'personal' && category !== 'taxPayments')
  )
    return null
  const anchor = parseLocalDateTime(`${month}-01`)
  const through = rawThrough === null ? null : parseLocalDate(rawThrough)
  if (
    !anchor ||
    (rawThrough !== null &&
      (!through || period !== 'year' || through.getFullYear() !== anchor.getFullYear()))
  ) {
    return null
  }
  return { anchor, period, category, through } as const
}
