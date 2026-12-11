import { toLocalDate } from '@/lib/dates'
import {
  calendarQueryOf,
  daysOf,
  monthGridDays,
  periodRange,
  shiftPeriod,
  shiftWeekToEdge,
  touchesDay,
  visibleWeekDays,
} from '../period'

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day)
const keys = (days: Date[]) => days.map(toLocalDate)

describe('periodRange', () => {
  it('weeks run Monday → Sunday (half-open)', () => {
    // Wednesday 12 March 2025
    const { start, end } = periodRange('settimana', d(2025, 3, 12))
    expect(toLocalDate(start)).toBe('2025-03-10')
    expect(toLocalDate(end)).toBe('2025-03-17')
    // A Sunday belongs to the week that started the Monday before.
    expect(toLocalDate(periodRange('settimana', d(2025, 3, 16)).start)).toBe('2025-03-10')
  })

  it('day and month', () => {
    const day = periodRange('giorno', new Date(2025, 2, 12, 15, 30))
    expect([toLocalDate(day.start), toLocalDate(day.end)]).toEqual(['2025-03-12', '2025-03-13'])
    const month = periodRange('mese', d(2025, 2, 14))
    expect([toLocalDate(month.start), toLocalDate(month.end)]).toEqual(['2025-02-01', '2025-03-01'])
  })
})

describe('shiftPeriod', () => {
  it('moves by a day, a week or a month (clamped)', () => {
    expect(toLocalDate(shiftPeriod('giorno', d(2025, 3, 1), -1))).toBe('2025-02-28')
    expect(toLocalDate(shiftPeriod('settimana', d(2025, 3, 12), 1))).toBe('2025-03-19')
    expect(toLocalDate(shiftPeriod('mese', d(2025, 1, 31), 1))).toBe('2025-02-28')
  })
})

describe('shiftWeekToEdge', () => {
  it('goes to Monday forward and to the last visible day back', () => {
    // Wednesday 12 March 2025.
    expect(toLocalDate(shiftWeekToEdge(d(2025, 3, 12), 1, false))).toBe('2025-03-17')
    expect(toLocalDate(shiftWeekToEdge(d(2025, 3, 12), -1, false))).toBe('2025-03-07')
    expect(toLocalDate(shiftWeekToEdge(d(2025, 3, 12), -1, true))).toBe('2025-03-09')
    // From Monday back and from Friday forward.
    expect(toLocalDate(shiftWeekToEdge(d(2025, 3, 10), -1, false))).toBe('2025-03-07')
    expect(toLocalDate(shiftWeekToEdge(d(2025, 3, 14), 1, false))).toBe('2025-03-17')
  })
})

describe('calendarQueryOf', () => {
  it('day and week share the week query, month its own', () => {
    expect(calendarQueryOf('giorno', d(2025, 3, 12))).toMatchObject({
      view: 'WEEK',
      reference: '2025-03-10',
    })
    expect(calendarQueryOf('settimana', d(2025, 3, 16))).toMatchObject({
      view: 'WEEK',
      reference: '2025-03-10',
    })
    expect(calendarQueryOf('mese', d(2025, 3, 16))).toMatchObject({
      view: 'MONTH',
      reference: '2025-03-01',
    })
  })
})

describe('visibleWeekDays (Swift weekDays)', () => {
  const week = daysOf(periodRange('settimana', d(2025, 3, 12)))

  it('hides Saturday and Sunday without items', () => {
    const items = [{ start: '2025-03-11T09:00:00', end: '2025-03-11T10:00:00' }]
    expect(keys(visibleWeekDays(week, items))).toEqual([
      '2025-03-10',
      '2025-03-11',
      '2025-03-12',
      '2025-03-13',
      '2025-03-14',
    ])
  })

  it('shows a weekend day when an item touches it', () => {
    const items = [{ start: '2025-03-16T10:00:00', end: '2025-03-16T11:00:00' }]
    expect(keys(visibleWeekDays(week, items))).toEqual([
      '2025-03-10',
      '2025-03-11',
      '2025-03-12',
      '2025-03-13',
      '2025-03-14',
      '2025-03-16',
    ])
    // An all-day block ending at Saturday 00:00 does not touch Saturday.
    const friday = [{ start: '2025-03-14T00:00:00', end: '2025-03-15T00:00:00' }]
    expect(keys(visibleWeekDays(week, friday))).toHaveLength(5)
  })
})

describe('touchesDay', () => {
  it('uses half-open intervals', () => {
    const block = { start: '2025-03-14T00:00:00', end: '2025-03-15T00:00:00' }
    expect(touchesDay(block, d(2025, 3, 14))).toBe(true)
    expect(touchesDay(block, d(2025, 3, 15))).toBe(false)
    expect(touchesDay(block, d(2025, 3, 13))).toBe(false)
  })
})

describe('monthGridDays', () => {
  it('covers the month with whole Monday-first weeks', () => {
    const days = monthGridDays(d(2025, 3, 12))
    expect(days).toHaveLength(42)
    expect(toLocalDate(days[0] ?? new Date())).toBe('2025-02-24')
    expect(toLocalDate(days.at(-1) ?? new Date())).toBe('2025-04-06')
    // February 2021 starts on a Monday and has exactly 4 weeks.
    expect(monthGridDays(d(2021, 2, 10))).toHaveLength(28)
  })
})
