/**
 * Agenda periods (Swift `AgendaPeriod`: Giorno / Settimana / Mese) over local dates. Weeks run
 * Monday → Sunday like the backend `CalendarView.WEEK`. Every helper builds dates from
 * Y/M/D (DST-safe) and treats ranges as half-open `[start, end)`.
 */
import type { CalendarView, LocalDate } from '@/api/types'
import {
  addDays,
  addMonthsLocal,
  startOfDayLocal,
  startOfWeekMonday,
  toLocalDate,
} from '@/lib/dates'

export const AGENDA_PERIODS = ['giorno', 'settimana', 'mese'] as const
export type AgendaPeriod = (typeof AGENDA_PERIODS)[number]

export function isAgendaPeriod(value: unknown): value is AgendaPeriod {
  return typeof value === 'string' && (AGENDA_PERIODS as readonly string[]).includes(value)
}

export interface DayRange {
  /** Midnight of the first day. */
  start: Date
  /** Midnight after the last day (exclusive). */
  end: Date
}

/** The day, the Monday–Sunday week or the month containing `date`. */
export function periodRange(period: AgendaPeriod, date: Date): DayRange {
  const day = startOfDayLocal(date)
  switch (period) {
    case 'giorno':
      return { start: day, end: addDays(day, 1) }
    case 'settimana': {
      const monday = startOfWeekMonday(day)
      return { start: monday, end: addDays(monday, 7) }
    }
    case 'mese':
      return {
        start: new Date(day.getFullYear(), day.getMonth(), 1),
        end: new Date(day.getFullYear(), day.getMonth() + 1, 1),
      }
  }
}

/** Midnights of every day in `[start, end)`. */
export function daysOf({ start, end }: DayRange): Date[] {
  const days: Date[] = []
  for (let cursor = start; cursor < end; cursor = addDays(cursor, 1)) days.push(cursor)
  return days
}

/** Previous/next period (Swift `move(±1)`): ±1 day, ±7 days, ±1 month (clamped day). */
export function shiftPeriod(period: AgendaPeriod, date: Date, direction: -1 | 1): Date {
  const day = startOfDayLocal(date)
  switch (period) {
    case 'giorno':
      return addDays(day, direction)
    case 'settimana':
      return addDays(day, 7 * direction)
    case 'mese':
      return addMonthsLocal(day, direction)
  }
}

/**
 * Week arrows of the day view: the selected day lands on the edge of the new week next to the
 * previous one — Monday going forward, the last visible day (Friday, or Sunday with weekends)
 * going back.
 */
export function shiftWeekToEdge(date: Date, direction: -1 | 1, showWeekends: boolean): Date {
  const monday = startOfWeekMonday(addDays(startOfDayLocal(date), 7 * direction))
  return direction === 1 ? monday : addDays(monday, showWeekends ? 6 : 4)
}

/**
 * What the Agenda fetches for a period: day and week views share the week (the mobile week
 * strip needs its dots, and moving between days of a week is instant); month fetches the month.
 * `reference` is normalised (Monday / first of the month) so every view shares the cache.
 */
export function calendarQueryOf(
  period: AgendaPeriod,
  date: Date,
): { view: CalendarView; reference: LocalDate; range: DayRange } {
  if (period === 'mese') {
    const range = periodRange('mese', date)
    return { view: 'MONTH', reference: toLocalDate(range.start), range }
  }
  const range = periodRange('settimana', date)
  return { view: 'WEEK', reference: toLocalDate(range.start), range }
}

/** Something with a local start/end (`YYYY-MM-DDTHH:mm:ss`), e.g. a calendar slot. */
export interface Timed {
  start: string
  end: string
}

/** `true` when `[item.start, item.end)` touches the day of `day` (instant items count). */
export function touchesDay(item: Timed, day: Date): boolean {
  const from = toLocalDate(day)
  const to = toLocalDate(addDays(day, 1))
  const start = item.start
  const end = item.end > item.start ? item.end : item.start
  return start < `${to}T00:00:00` && (end > `${from}T00:00:00` || start.startsWith(from))
}

const isWeekend = (day: Date) => day.getDay() === 0 || day.getDay() === 6

/**
 * Columns of the week grid (Swift `weekDays`): Monday–Friday always, Saturday and Sunday only
 * when a visible item touches them.
 */
export function visibleWeekDays(days: readonly Date[], items: readonly Timed[]): Date[] {
  return days.filter((day) => !isWeekend(day) || items.some((item) => touchesDay(item, day)))
}

/**
 * Days of the month grid: whole Monday-first weeks covering the month of `date` (leading and
 * trailing days of the adjacent months included), 4–6 rows of 7.
 */
export function monthGridDays(date: Date): Date[] {
  const { start, end } = periodRange('mese', date)
  const first = startOfWeekMonday(start)
  const lastDay = addDays(end, -1)
  const after = addDays(startOfWeekMonday(lastDay), 7)
  return daysOf({ start: first, end: after })
}

export function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}
