import { describe, expect, it } from 'vitest'
import { doubleBookings, doubleBookingsBySession, type BookingCandidate } from '../doubleBooking'

const session = (
  id: string,
  start: string,
  clientIds: string[],
  status: BookingCandidate['status'] = 'PLANNED',
): BookingCandidate => ({ id, start, status, serviceId: null, courseId: null, clientIds })

describe('doubleBookings', () => {
  it('flags a client booked twice on the same day, sessions by start', () => {
    const result = doubleBookings([
      session('b', '2026-12-14T18:00:00', ['anna']),
      session('a', '2026-12-14T09:00:00', ['anna', 'bruno']),
      session('c', '2026-12-15T09:00:00', ['anna']),
    ])
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ clientId: 'anna', day: '2026-12-14' })
    expect(result[0]?.sessions.map((s) => s.id)).toEqual(['a', 'b'])
  })

  it('ignores cancelled and no-show bookings and repeated ids in one session', () => {
    expect(
      doubleBookings([
        session('a', '2026-12-14T09:00:00', ['anna', 'anna']),
        session('b', '2026-12-14T18:00:00', ['anna'], 'CANCELLED'),
        session('c', '2026-12-14T19:00:00', ['anna'], 'NO_SHOW'),
      ]),
    ).toEqual([])
  })

  it('indexes the bookings by session', () => {
    const bookings = doubleBookings([
      session('a', '2026-12-14T09:00:00', ['anna', 'bruno']),
      session('b', '2026-12-14T18:00:00', ['anna', 'bruno']),
    ])
    const bySession = doubleBookingsBySession(bookings)
    expect(bySession.get('a')?.map((b) => b.clientId).sort()).toEqual(['anna', 'bruno'])
    expect(bySession.get('b')).toHaveLength(2)
  })
})
