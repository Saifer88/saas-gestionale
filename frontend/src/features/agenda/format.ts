import { addMinutes, format } from 'date-fns'
import { it } from 'date-fns/locale'
import i18n from 'i18next'
import type { SessionDetail } from '@/api/types'
import {
  addDays,
  formatLocalDateTime,
  formatLongDay,
  formatTime,
  parseLocalDateTime,
} from '@/lib/dates'
import { periodRange, type AgendaPeriod } from './domain/period'

/** `"09:00 – 10:00"` (Swift `hourLabel(start) – hourLabel(end)`). */
export function timeRange(start: string, end: string): string {
  return `${formatTime(start)} – ${formatTime(end)}`
}

export function sessionEnd(session: Pick<SessionDetail, 'startDate' | 'durationMinutes'>): string {
  const start = parseLocalDateTime(session.startDate)
  return start ? formatLocalDateTime(addMinutes(start, session.durationMinutes)) : session.startDate
}

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase('it-IT') + text.slice(1)

/**
 * Title of the visible period: "Mercoledì 12 marzo", "10 – 16 marzo" (or "28 aprile – 4
 * maggio"), "Marzo 2025".
 */
export function periodTitle(period: AgendaPeriod, date: Date): string {
  if (period === 'giorno') return formatLongDay(date)
  if (period === 'mese') return capitalize(format(date, 'LLLL yyyy', { locale: it }))
  const { start, end } = periodRange('settimana', date)
  const last = addDays(end, -1)
  const sameMonth = start.getMonth() === last.getMonth()
  const from = format(start, sameMonth ? 'd' : 'd MMMM', { locale: it })
  const to = format(last, start.getFullYear() === last.getFullYear() ? 'd MMMM' : 'd MMMM yyyy', {
    locale: it,
  })
  return i18n.t('agenda:range', { from, to })
}
