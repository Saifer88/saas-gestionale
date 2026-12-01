/**
 * Unavailability editor values (web addition: Swift only displays the blocks). An all-day
 * block covers whole days: first day at 00:00 to the day after the last at 00:00 (the backend
 * compares half-open intervals), `allDay: true`.
 */
import i18n from 'i18next'
import type { LocalDate, Unavailability, UnavailabilityDraft } from '@/api/types'
import { addDays, combineDateTime, parseLocalDate, toLocalDate } from '@/lib/dates'

export interface UnavailabilityValues {
  reason: string
  allDay: boolean
  /** `YYYY-MM-DD`: start day, or first day when all-day. */
  startDay: LocalDate
  /** `HH:mm` */
  startTime: string
  /** `YYYY-MM-DD`: end day, or last day (inclusive) when all-day. */
  endDay: LocalDate
  /** `HH:mm` */
  endTime: string
  notes: string
}

export type UnavailabilityErrors = Partial<
  Record<'startDay' | 'startTime' | 'endDay' | 'endTime', string>
>

export function newUnavailabilityValues(day: Date): UnavailabilityValues {
  const date = toLocalDate(day)
  return {
    reason: '',
    allDay: false,
    startDay: date,
    startTime: '09:00',
    endDay: date,
    endTime: '10:00',
    notes: '',
  }
}

export function unavailabilityToValues(block: Unavailability): UnavailabilityValues {
  const startDay = block.startDate.slice(0, 10)
  let endDay = block.endDate.slice(0, 10)
  if (block.allDay && block.endDate.slice(11, 19) === '00:00:00' && endDay > startDay) {
    const end = parseLocalDate(endDay)
    if (end) endDay = toLocalDate(addDays(end, -1))
  }
  return {
    reason: block.reason ?? '',
    allDay: block.allDay,
    startDay,
    startTime: block.startDate.slice(11, 16),
    endDay,
    endTime: block.endDate.slice(11, 16),
    notes: block.notes ?? '',
  }
}

export function sameUnavailabilityValues(a: UnavailabilityValues, b: UnavailabilityValues) {
  return (Object.keys(a) as (keyof UnavailabilityValues)[]).every((key) => a[key] === b[key])
}

/** The request body, or the field errors (backend message for an end not after the start). */
export function toUnavailabilityDraft(
  values: UnavailabilityValues,
):
  | { draft: UnavailabilityDraft; errors?: undefined }
  | { draft?: undefined; errors: UnavailabilityErrors } {
  const t = i18n.t.bind(i18n)
  const base = { reason: values.reason.trim(), notes: values.notes.trim() }
  if (values.allDay) {
    const first = parseLocalDate(values.startDay)
    const last = parseLocalDate(values.endDay)
    const errors: UnavailabilityErrors = {
      startDay: first ? undefined : t('agenda:unavailability.validation.invalidDate'),
      endDay: last
        ? first && last < first
          ? t('agenda:unavailability.validation.lastBeforeFirst')
          : undefined
        : t('agenda:unavailability.validation.invalidDate'),
    }
    if (!first || !last || errors.startDay || errors.endDay) return { errors }
    return {
      draft: {
        ...base,
        startDate: `${toLocalDate(first)}T00:00:00`,
        endDate: `${toLocalDate(addDays(last, 1))}T00:00:00`,
        allDay: true,
      },
    }
  }
  const errors: UnavailabilityErrors = {}
  if (!parseLocalDate(values.startDay))
    errors.startDay = t('agenda:unavailability.validation.invalidDate')
  if (!parseLocalDate(values.endDay))
    errors.endDay = t('agenda:unavailability.validation.invalidDate')
  const start = errors.startDay ? null : combineDateTime(values.startDay, values.startTime)
  const end = errors.endDay ? null : combineDateTime(values.endDay, values.endTime)
  if (!errors.startDay && !start)
    errors.startTime = t('agenda:unavailability.validation.invalidTime')
  if (!errors.endDay && !end) errors.endTime = t('agenda:unavailability.validation.invalidTime')
  if (start && end && end <= start) {
    errors.endTime = t('agenda:unavailability.validation.endBeforeStart')
  }
  if (!start || !end || Object.values(errors).some(Boolean)) return { errors }
  return { draft: { ...base, startDate: start, endDate: end, allDay: false } }
}
