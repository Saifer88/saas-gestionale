import type { CalendarSlot, LocalDateTime } from '@/api/types'
import { addDays, startOfDayLocal } from '@/lib/dates'
import { plusMinutesLocal } from './suggestions'

export const BATCH_LIMIT = 30
export const BATCH_WINDOW_STEP = 5
export const BATCH_WINDOW_SIZE = 15
export const batchStart = (start: string): LocalDateTime => `${start.slice(0, 16)}:00`

const isWeekend = (day: Date) => day.getDay() === 0 || day.getDay() === 6

export function batchDays(start: Date, showWeekends: boolean, count: number): Date[] {
  const result: Date[] = []
  for (let day = startOfDayLocal(start); result.length < count; day = addDays(day, 1)) {
    if (showWeekends || !isWeekend(day)) result.push(day)
  }
  return result
}

export function shiftBatchDays(start: Date, showWeekends: boolean, direction: -1 | 1, count: number): Date {
  let day = startOfDayLocal(start)
  for (let moved = 0; moved < count;) {
    day = addDays(day, direction)
    if (showWeekends || !isWeekend(day)) moved++
  }
  return day
}

export interface BatchRow {
  id: string
  start: LocalDateTime
}

export interface BatchSlots {
  rows: BatchRow[]
  duration: number
  unavailable: (start: string) => boolean
}

export function batchIntervals(batch: BatchSlots | undefined) {
  return batch?.rows.flatMap(({ start }) =>
    start ? [{ start, end: plusMinutesLocal(start, batch.duration) }] : [],
  ) ?? []
}

export function batchSlotBusy(start: string, duration: number, slots: readonly CalendarSlot[]) {
  const from = batchStart(start)
  const to = plusMinutesLocal(from, duration)
  const seconds = (value: string) => value.length === 16 ? `${value}:00` : value
  return slots.some((slot) =>
    (slot.type === 'UNAVAILABILITY' || slot.status === 'PLANNED') &&
    seconds(slot.start) < to && seconds(slot.end) > from,
  )
}
