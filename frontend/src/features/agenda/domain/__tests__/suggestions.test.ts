import type { CalendarSlot } from '@/api/types'
import { toLocalDate } from '@/lib/dates'
import {
  QUICK_HOURS,
  availableHours,
  intervalState,
  isAvailable,
  plusMinutesLocal,
  startOnDay,
  suggestedDays,
} from '../suggestions'

function session(
  id: string,
  start: string,
  end: string,
  status: CalendarSlot['status'] = 'PLANNED',
): CalendarSlot {
  return {
    type: 'SESSION',
    id,
    start,
    end,
    allDay: false,
    status,
    serviceId: null,
    courseId: null,
    clientIds: [],
    reason: null,
    notes: null,
  }
}

function block(id: string, start: string, end: string): CalendarSlot {
  return { ...session(id, start, end), type: 'UNAVAILABILITY', status: null, reason: 'Visita' }
}

/** Wednesday 12 March 2025, 10:30. */
const NOW = new Date(2025, 2, 12, 10, 30)
const WEDNESDAY = new Date(2025, 2, 12)

describe('suggestedDays', () => {
  it('runs from today to next Friday without weekends (Swift)', () => {
    expect(suggestedDays(NOW).map(toLocalDate)).toEqual([
      '2025-03-12',
      '2025-03-13',
      '2025-03-14',
      '2025-03-17',
      '2025-03-18',
      '2025-03-19',
      '2025-03-20',
      '2025-03-21',
    ])
  })

  it('on a Saturday proposes only next week', () => {
    expect(suggestedDays(new Date(2025, 2, 15, 9)).map(toLocalDate)).toEqual([
      '2025-03-17',
      '2025-03-18',
      '2025-03-19',
      '2025-03-20',
      '2025-03-21',
    ])
  })
})

describe('availableHours', () => {
  const slots = [
    session('planned', '2025-03-12T13:00:00', '2025-03-12T14:00:00'),
    session('completed', '2025-03-12T15:30:00', '2025-03-12T16:30:00', 'COMPLETED'),
    session('provisional', '2025-03-12T17:00:00', '2025-03-12T18:00:00', 'PROVISIONAL'),
    session('absent', '2025-03-12T18:00:00', '2025-03-12T19:00:00', 'NO_SHOW'),
    block('medical', '2025-03-12T19:00:00', '2025-03-12T20:00:00'),
  ]

  it('uses the Swift quick hours', () => {
    expect(QUICK_HOURS).toEqual([7, 8, 9, 10, 13, 14, 15, 16, 17, 18, 19, 20])
  })

  it('drops past hours and hours blocked by PLANNED/COMPLETED sessions or unavailability', () => {
    expect(availableHours(WEDNESDAY, 60, slots, null, NOW)).toEqual([
      '2025-03-12T14:00:00',
      '2025-03-12T17:00:00',
      '2025-03-12T18:00:00',
      '2025-03-12T20:00:00',
    ])
  })

  it('never blocks the edited session with itself', () => {
    expect(availableHours(WEDNESDAY, 60, slots, 'planned', NOW)).toContain('2025-03-12T13:00:00')
  })

  it('returns every quick hour of a free future day, none for an invalid duration', () => {
    const friday = new Date(2025, 2, 14)
    expect(availableHours(friday, 60, slots, null, NOW)).toHaveLength(QUICK_HOURS.length)
    expect(availableHours(friday, 0, slots, null, NOW)).toEqual([])
    expect(availableHours(friday, 1441, slots, null, NOW)).toEqual([])
  })
})

describe('isAvailable / intervalState', () => {
  const slots = [
    session('s', '2025-03-12T13:00:00', '2025-03-12T14:00:00'),
    block('b', '2025-03-12T13:30:00', '2025-03-12T15:00:00'),
  ]

  it('uses half-open intervals (back to back is free)', () => {
    expect(isAvailable('2025-03-12T12:00:00', 60, slots)).toBe(true)
    expect(isAvailable('2025-03-12T15:00:00', 30, slots)).toBe(true)
    expect(isAvailable('2025-03-12T12:30:00', 60, slots)).toBe(false)
  })

  it('reports unavailability before an occupied slot', () => {
    expect(intervalState('2025-03-12T13:00:00', 60, slots)).toBe('unavailable')
    expect(intervalState('2025-03-12T12:30:00', 45, slots)).toBe('occupied')
    expect(intervalState('2025-03-12T12:30:00', 45, slots, 's')).toBe('free')
  })
})

describe('startOnDay / plusMinutesLocal', () => {
  it('keeps the same hour on the new day when free, else the first free hour', () => {
    const busyFriday = [session('f', '2025-03-14T18:00:00', '2025-03-14T19:00:00')]
    const friday = new Date(2025, 2, 14)
    expect(startOnDay(friday, '2025-03-12T09:00:00', 60, busyFriday, null, NOW)).toBe(
      '2025-03-14T09:00:00',
    )
    expect(startOnDay(friday, '2025-03-12T18:00:00', 60, busyFriday, null, NOW)).toBe(
      '2025-03-14T07:00:00',
    )
  })

  it('adds minutes on the wall clock', () => {
    expect(plusMinutesLocal('2025-03-12T23:30:00', 45)).toBe('2025-03-13T00:15:00')
  })
})
