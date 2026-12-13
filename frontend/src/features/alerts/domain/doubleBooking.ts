/**
 * "Prenotata più volte nello stesso giorno": a client with two or more live bookings (not
 * cancelled, not no-show) starting on the same day.
 */
import type { LocalDate, SessionStatus, Uuid } from '@/api/types'

export interface BookingCandidate {
  id: Uuid
  /** Local start, `YYYY-MM-DDTHH:mm:ss`. */
  start: string
  status: SessionStatus | null
  serviceId: Uuid | null
  courseId: Uuid | null
  clientIds: readonly Uuid[]
}

export interface DoubleBooking {
  clientId: Uuid
  day: LocalDate
  /** The bookings of that client on that day, by start. */
  sessions: BookingCandidate[]
}

const live = (status: SessionStatus | null) => status !== 'CANCELLED' && status !== 'NO_SHOW'

/** Every client booked more than once on the same day, by day then by first start. */
export function doubleBookings(sessions: readonly BookingCandidate[]): DoubleBooking[] {
  const groups = new Map<string, DoubleBooking>()
  for (const session of sessions) {
    if (!live(session.status)) continue
    const day = session.start.slice(0, 10)
    for (const clientId of new Set(session.clientIds)) {
      const key = `${day}|${clientId}`
      const group = groups.get(key) ?? { clientId, day, sessions: [] }
      if (!group.sessions.some((s) => s.id === session.id)) group.sessions.push(session)
      groups.set(key, group)
    }
  }
  return [...groups.values()]
    .filter((group) => group.sessions.length > 1)
    .map((group) => ({
      ...group,
      sessions: group.sessions.toSorted((a, b) => a.start.localeCompare(b.start)),
    }))
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) ||
        (a.sessions[0]?.start ?? '').localeCompare(b.sessions[0]?.start ?? ''),
    )
}

/** The double bookings each session is part of. */
export function doubleBookingsBySession(
  bookings: readonly DoubleBooking[],
): Map<Uuid, DoubleBooking[]> {
  const result = new Map<Uuid, DoubleBooking[]>()
  for (const booking of bookings) {
    for (const session of booking.sessions) {
      result.set(session.id, [...(result.get(session.id) ?? []), booking])
    }
  }
  return result
}
