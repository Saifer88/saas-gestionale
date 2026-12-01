/**
 * Course labels: weekday (ISO 1 = Monday … 7 = Sunday, like the backend `weekday`) and the
 * schedule line of the list and the detail, "Martedì · 19:00 · 60 min".
 */
import i18n from 'i18next'
import type { CourseSummary, OccurrenceSkipReason } from '@/api/types'

/** ISO weekdays in the Swift order (Monday → Sunday). */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const
export type Weekday = (typeof WEEKDAYS)[number]

export function isWeekday(value: unknown): value is Weekday {
  return (WEEKDAYS as readonly unknown[]).includes(value)
}

/** "Martedì". */
export function weekdayLabel(weekday: number): string {
  return isWeekday(weekday) ? i18n.t(`common:weekdays.${weekday}`) : '—'
}

/** "M" (the editor segmented control; the full name is the accessible label). */
export function weekdayNarrow(weekday: Weekday): string {
  return i18n.t(`common:weekdaysNarrow.${weekday}`)
}

/** `"19:00:00"` → `"19:00"`. */
export function courseTime(startTime: string): string {
  return startTime.slice(0, 5)
}

/** "Martedì · 19:00 · 60 min". */
export function courseSchedule(
  course: Pick<CourseSummary, 'weekday' | 'startTime' | 'durationMinutes'>,
): string {
  return i18n.t('courses:schedule', {
    weekday: weekdayLabel(course.weekday),
    time: courseTime(course.startTime),
    minutes: course.durationMinutes,
  })
}

/** Skipped occurrence reasons: "Già presente" / "Sovrapposizione" / "Non disponibile". */
export function skipReasonLabel(reason: OccurrenceSkipReason): string {
  return i18n.t(`courses:generate.reasons.${reason}`)
}
