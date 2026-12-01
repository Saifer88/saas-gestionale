/**
 * Quick scheduling choices, port of Swift `SchedulingSuggestions`
 * (paola_gestionale/Sources/PaolaCore/SchedulingSuggestions.swift): weekday chips from today to
 * next Friday and the quick hours at minute 00 that are not past and free for the duration.
 *
 * "Free" follows the plan rule used by the overlap warnings: PLANNED and COMPLETED sessions and
 * every unavailability block, excluding the session being edited; intervals are half-open.
 */
import type { CalendarSlot, LocalDateTime, Uuid } from '@/api/types'
import {
  addDays,
  formatLocalDateTime,
  parseLocalDateTime,
  startOfDayLocal,
  weekDays,
} from '@/lib/dates'

/** Swift `SchedulingSuggestions.quickHours`. */
export const QUICK_HOURS = [7, 8, 9, 10, 13, 14, 15, 16, 17, 18, 19, 20] as const

/** Swift duration guard (1…1440 minutes). */
const MIN_DURATION = 1
const MAX_DURATION = 1440

type Busy = Pick<CalendarSlot, 'id' | 'type' | 'start' | 'end' | 'status'>

const isWeekend = (day: Date) => day.getDay() === 0 || day.getDay() === 6

/**
 * Swift `suggestedDays(from:)`: the days of the current week from today on plus next week,
 * weekends excluded (today → next Friday). Midnights.
 */
export function suggestedDays(now: Date): Date[] {
  const today = startOfDayLocal(now)
  const current = weekDays(today)
  const next = weekDays(addDays(current[0] ?? today, 7))
  return [...current.filter((day) => day >= today), ...next].filter((day) => !isWeekend(day))
}

/** `start` + `minutes` on the wall clock (`YYYY-MM-DDTHH:mm:ss`). */
export function plusMinutesLocal(start: LocalDateTime, minutes: number): LocalDateTime {
  const date = parseLocalDateTime(start)
  if (!date) return start
  return formatLocalDateTime(
    new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      date.getHours(),
      date.getMinutes() + minutes,
      date.getSeconds(),
    ),
  )
}

/** Slots that block a time: PLANNED/COMPLETED sessions (not `excludingId`) and unavailability. */
export function blockingSlots<T extends Busy>(slots: readonly T[], excludingId?: Uuid | null): T[] {
  return slots.filter((slot) =>
    slot.type === 'UNAVAILABILITY'
      ? true
      : slot.id !== excludingId && (slot.status === 'PLANNED' || slot.status === 'COMPLETED'),
  )
}

export type IntervalState = 'free' | 'occupied' | 'unavailable'

/**
 * What `[start, start + duration)` meets: an unavailability block wins over a session
 * (`'unavailable'`), then a blocking session (`'occupied'`), else `'free'`.
 */
export function intervalState(
  start: LocalDateTime,
  durationMinutes: number,
  slots: readonly Busy[],
  excludingId?: Uuid | null,
): IntervalState {
  const end = plusMinutesLocal(start, durationMinutes)
  const hits = blockingSlots(slots, excludingId).filter(
    (slot) => slot.start < end && slot.end > start,
  )
  if (hits.some((slot) => slot.type === 'UNAVAILABILITY')) return 'unavailable'
  return hits.length > 0 ? 'occupied' : 'free'
}

/** Swift `isAvailable`: nothing blocking overlaps `[start, start + duration)`. */
export function isAvailable(
  start: LocalDateTime,
  durationMinutes: number,
  slots: readonly Busy[],
  excludingId?: Uuid | null,
): boolean {
  if (durationMinutes < MIN_DURATION || durationMinutes > MAX_DURATION) return false
  return intervalState(start, durationMinutes, slots, excludingId) === 'free'
}

/**
 * Swift `availableHours(on:)`: the quick hours of `day` at minute 00, not before `now`, free for
 * the duration. Empty for a duration outside 1…1440.
 */
export function availableHours(
  day: Date,
  durationMinutes: number,
  slots: readonly Busy[],
  excludingId: Uuid | null,
  now: Date,
): LocalDateTime[] {
  if (durationMinutes < MIN_DURATION || durationMinutes > MAX_DURATION) return []
  const nowValue = formatLocalDateTime(now)
  const base = startOfDayLocal(day)
  return QUICK_HOURS.map((hour) =>
    formatLocalDateTime(new Date(base.getFullYear(), base.getMonth(), base.getDate(), hour)),
  ).filter(
    (candidate) =>
      candidate >= nowValue && isAvailable(candidate, durationMinutes, slots, excludingId),
  )
}

/**
 * Swift `AppointmentQuickChoices.selectDay`: the same hour on the new day when it is free,
 * else the first free quick hour. Without free hours the current time of day is kept on the new
 * day (Swift moves to midnight; deviation).
 */
export function startOnDay(
  day: Date,
  current: LocalDateTime,
  durationMinutes: number,
  slots: readonly Busy[],
  excludingId: Uuid | null,
  now: Date,
): LocalDateTime {
  const hours = availableHours(day, durationMinutes, slots, excludingId, now)
  const currentHour = current.slice(11, 13)
  const sameHour = hours.find((hour) => hour.slice(11, 13) === currentHour)
  if (sameHour) return sameHour
  if (hours[0]) return hours[0]
  const base = startOfDayLocal(day)
  const time = parseLocalDateTime(current)
  return formatLocalDateTime(
    new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      time?.getHours() ?? 9,
      time?.getMinutes() ?? 0,
    ),
  )
}
