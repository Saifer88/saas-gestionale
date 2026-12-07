/**
 * Calendar geometry. Mobile day view: Swift `AgendaScheduling.hourRows` (one row per hour
 * 07–21, extended to the items of the day). Desktop grid: minutes from the first hour and
 * side-by-side lanes for overlapping items, 30-minute cells.
 */
import { addDays, toLocalDate } from '@/lib/dates'
import type { Timed } from './period'

export const FIRST_HOUR = 7
export const LAST_HOUR = 21
export const SLOT_MINUTES = 30
const DAY_MINUTES = 24 * 60

export interface HourBounds {
  /** First hour row (label "07:00"). */
  first: number
  /** Last hour row (label "21:00": the grid ends at 22:00). */
  last: number
}

/** Minutes since midnight of a `YYYY-MM-DDTHH:mm[:ss]` value. */
export function minutesOf(value: string): number {
  return Number(value.slice(11, 13)) * 60 + Number(value.slice(14, 16))
}

/**
 * The part of `item` inside the day of `day`, in minutes since midnight (`null` when it does
 * not touch the day). An item that began earlier starts at 0, one that ends later ends at 1440.
 */
export function dayInterval(item: Timed, day: Date): { start: number; end: number } | null {
  const date = toLocalDate(day)
  const next = toLocalDate(addDays(day, 1))
  const dayStart = `${date}T00:00:00`
  const dayEnd = `${next}T00:00:00`
  const end = item.end > item.start ? item.end : item.start
  if (item.start >= dayEnd) return null
  if (end <= dayStart && !item.start.startsWith(date)) return null
  const start = item.start < dayStart ? 0 : minutesOf(item.start)
  const stop = end >= dayEnd ? DAY_MINUTES : minutesOf(end)
  return { start, end: Math.max(start, stop) }
}

/** Hours 07–21 extended to include every timed item on the given days. */
export function hourBounds(days: readonly Date[], items: readonly Timed[]): HourBounds {
  let first = FIRST_HOUR
  let last = LAST_HOUR
  for (const day of days) {
    for (const item of items) {
      const span = dayInterval(item, day)
      if (!span) continue
      first = Math.min(first, Math.floor(span.start / 60))
      last = Math.max(last, Math.ceil(span.end / 60) - 1)
    }
  }
  return { first: Math.max(0, first), last: Math.min(23, Math.max(first, last)) }
}

export interface HourRow<S, B> {
  hour: number
  /** Sessions starting in this hour of the day, by start. */
  sessions: S[]
  /** Unavailability starting in this hour (or, in the first row, begun before the day). */
  blocks: B[]
  /** Nothing starts here but an unavailability covers the whole hour. */
  covered: boolean
}

/**
 * Hour rows of the mobile day view. `blocks` are timed (not all-day) unavailability; all-day
 * ones are shown as a banner instead.
 */
export function hourRows<S extends Timed, B extends Timed>(
  day: Date,
  sessions: readonly S[],
  blocks: readonly B[],
  additional: readonly Timed[] = [],
): HourRow<S, B>[] {
  const date = toLocalDate(day)
  const daySessions = sessions.filter((s) => s.start.startsWith(date))
  const dayBlocks = blocks
    .map((block) => ({ block, span: dayInterval(block, day) }))
    .filter((entry): entry is { block: B; span: { start: number; end: number } } => !!entry.span)
  const bounds = hourBounds([day], [...daySessions, ...dayBlocks.map((entry) => entry.block), ...additional])
  const rows: HourRow<S, B>[] = []
  for (let hour = bounds.first; hour <= bounds.last; hour += 1) {
    const from = hour * 60
    const to = from + 60
    const startsHere = (minute: number) =>
      (minute >= from && minute < to) || (hour === bounds.first && minute < from)
    const rowSessions = daySessions
      .filter((s) => startsHere(minutesOf(s.start)))
      .sort((a, b) => a.start.localeCompare(b.start))
    const rowBlocks = dayBlocks
      .filter((entry) => startsHere(entry.span.start))
      .map((entry) => entry.block)
    const covered =
      rowSessions.length === 0 &&
      rowBlocks.length === 0 &&
      dayBlocks.some((entry) => entry.span.start <= from && entry.span.end >= to)
    rows.push({ hour, sessions: rowSessions, blocks: rowBlocks, covered })
  }
  return rows
}

export interface Placed<T> {
  item: T
  /** Minutes from the top of the grid (the first hour). */
  top: number
  /** Minutes of visible duration (≥ 0). */
  height: number
  /** 0-based lane among overlapping items. */
  lane: number
  /** Lanes of the overlap cluster (the item width is 1 / lanes). */
  lanes: number
}

/**
 * Positions the items of one day column. Overlapping items share the width in lanes (greedy:
 * first free lane, clusters of transitively overlapping items share the lane count).
 */
export function layoutColumn<T extends Timed>(
  day: Date,
  items: readonly T[],
  bounds: HourBounds,
  minDisplayMinutes = 1,
): Placed<T>[] {
  const top = bounds.first * 60
  const bottom = (bounds.last + 1) * 60
  const spans = items
    .map((item) => ({ item, span: dayInterval(item, day) }))
    .filter((entry): entry is { item: T; span: { start: number; end: number } } => !!entry.span)
    .map(({ item, span }) => {
      const start = Math.min(Math.max(span.start, top), bottom)
      const end = Math.min(Math.max(span.end, start), bottom)
      return { item, start, end }
    })
    .sort((a, b) => a.start - b.start || b.end - a.end)

  const placed: Placed<T>[] = []
  let cluster: { entry: (typeof spans)[number]; lane: number }[] = []
  let laneEnds: number[] = []
  let clusterEnd = Number.NEGATIVE_INFINITY
  const flush = () => {
    const lanes = Math.max(1, laneEnds.length)
    for (const { entry, lane } of cluster) {
      placed.push({
        item: entry.item,
        top: entry.start - top,
        height: entry.end - entry.start,
        lane,
        lanes,
      })
    }
    cluster = []
    laneEnds = []
  }
  for (const entry of spans) {
    // Pack by the rendered footprint, but return the actual duration.
    const end = Math.max(entry.end, entry.start + minDisplayMinutes)
    if (entry.start >= clusterEnd) {
      flush()
      clusterEnd = Number.NEGATIVE_INFINITY
    }
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= entry.start)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(end)
    } else {
      laneEnds[lane] = end
    }
    cluster.push({ entry, lane })
    clusterEnd = Math.max(clusterEnd, end)
  }
  flush()
  return placed
}

/** Start minutes (since midnight) of the 30-minute cells between the bounds. */
export function slotStarts(bounds: HourBounds): number[] {
  const starts: number[] = []
  for (let minute = bounds.first * 60; minute < (bounds.last + 1) * 60; minute += SLOT_MINUTES) {
    starts.push(minute)
  }
  return starts
}

/** `"HH:mm"` of minutes since midnight. */
export function clockLabel(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
