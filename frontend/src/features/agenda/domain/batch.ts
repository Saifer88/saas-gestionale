import type { CalendarSlot, LocalDateTime } from '@/api/types'
import { plusMinutesLocal } from './suggestions'

export const BATCH_LIMIT = 30
export const batchStart = (start: string): LocalDateTime => `${start.slice(0, 16)}:00`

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
