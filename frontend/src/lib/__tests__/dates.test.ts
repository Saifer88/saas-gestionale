import {
  addDays,
  addMonthsLocal,
  combineDateTime,
  endOfDayLocalDateTime,
  formatLongDay,
  formatTime,
  formatWeekdayDay,
  parseTime,
  startOfWeekMonday,
  weekDays,
  formatDateTime,
  formatDay,
  formatLocalDateTime,
  parseLocalDate,
  parseLocalDateTime,
  toLocalDate,
  toLocalDateTime,
} from '../dates'

describe('LocalDate', () => {
  it('parses as local midnight', () => {
    const date = parseLocalDate('2025-03-12')!
    expect(date.getFullYear()).toBe(2025)
    expect(date.getMonth()).toBe(2)
    expect(date.getDate()).toBe(12)
    expect(date.getHours()).toBe(0)
  })

  it('rejects malformed or impossible dates', () => {
    expect(parseLocalDate('2025-02-30')).toBeNull()
    expect(parseLocalDate('12/03/2025')).toBeNull()
    expect(parseLocalDate('')).toBeNull()
    expect(parseLocalDate(null)).toBeNull()
  })

  it('formats back to the wire format', () => {
    expect(toLocalDate(new Date(2025, 0, 5))).toBe('2025-01-05')
  })
})

describe('LocalDateTime', () => {
  it('parses without applying a time zone', () => {
    const date = parseLocalDateTime('2025-03-12T09:30:15')!
    expect([date.getHours(), date.getMinutes(), date.getSeconds()]).toEqual([9, 30, 15])
  })

  it('tolerates fractional seconds and missing seconds', () => {
    expect(parseLocalDateTime('2025-03-12T09:30:15.123456')!.getMilliseconds()).toBe(123)
    expect(parseLocalDateTime('2025-03-12T09:30')!.getMinutes()).toBe(30)
  })

  it('accepts a bare LocalDate', () => {
    expect(parseLocalDateTime('2025-03-12')!.getDate()).toBe(12)
  })

  it('formats as local time', () => {
    expect(formatLocalDateTime(new Date(2025, 2, 12, 9, 5, 7))).toBe('2025-03-12T09:05:07')
  })

  it('converts a date-only value to the start of the day', () => {
    expect(toLocalDateTime('2025-03-12')).toBe('2025-03-12T00:00:00')
    expect(toLocalDateTime(new Date(2025, 2, 12, 18, 0))).toBe('2025-03-12T00:00:00')
    expect(() => toLocalDateTime('nope')).toThrow(RangeError)
  })
})

describe('display formatting', () => {
  it('formats days in Italian', () => {
    expect(formatDay('2025-03-12')).toBe('12 marzo 2025')
    expect(formatDay('2025-03-12T23:59:00')).toBe('12 marzo 2025')
    expect(formatDay('garbage')).toBe('')
  })

  it('formats date and time', () => {
    expect(formatDateTime('2025-03-12T09:30:00')).toBe('12 mar 2025, 09:30')
  })
})

describe('calendar helpers', () => {
  it('adds calendar days keeping the wall-clock time (month and year rollover)', () => {
    expect(formatLocalDateTime(addDays(new Date(2025, 2, 30, 9, 30), 3))).toBe(
      '2025-04-02T09:30:00',
    )
    expect(toLocalDate(addDays(new Date(2025, 0, 1), -1))).toBe('2024-12-31')
  })

  it('starts the week on Monday (Sunday belongs to the previous week)', () => {
    expect(toLocalDate(startOfWeekMonday(new Date(2025, 2, 12, 15)))).toBe('2025-03-10')
    expect(toLocalDate(startOfWeekMonday(new Date(2025, 2, 16)))).toBe('2025-03-10')
    expect(toLocalDate(startOfWeekMonday(new Date(2025, 2, 10)))).toBe('2025-03-10')
    expect(weekDays(new Date(2025, 2, 12)).map(toLocalDate)).toEqual([
      '2025-03-10',
      '2025-03-11',
      '2025-03-12',
      '2025-03-13',
      '2025-03-14',
      '2025-03-15',
      '2025-03-16',
    ])
  })

  it('adds months clamping to the end of the month', () => {
    expect(toLocalDate(addMonthsLocal(new Date(2025, 0, 31), 1))).toBe('2025-02-28')
    expect(toLocalDate(addMonthsLocal(new Date(2024, 0, 31), 1))).toBe('2024-02-29')
    expect(toLocalDate(addMonthsLocal(new Date(2025, 2, 12), 3))).toBe('2025-06-12')
    expect(toLocalDate(addMonthsLocal(new Date(2025, 10, 15), 6))).toBe('2026-05-15')
  })

  it('formats times and capitalised Italian day labels', () => {
    expect(formatTime('2025-03-12T09:05:00')).toBe('09:05')
    expect(formatTime(new Date(2025, 2, 12, 18, 30))).toBe('18:30')
    expect(formatTime('garbage')).toBe('')
    expect(formatWeekdayDay('2025-04-09')).toBe('Mercoledì 9')
    expect(formatLongDay('2025-03-12')).toBe('Mercoledì 12 marzo')
  })

  it('parses times to minutes since midnight', () => {
    expect(parseTime('09:30')).toBe(570)
    expect(parseTime('19:00:00')).toBe(1140)
    expect(parseTime('24:00')).toBeNull()
    expect(parseTime('9:30')).toBeNull()
    expect(parseTime('')).toBeNull()
  })

  it('combines a day and a time into a LocalDateTime', () => {
    expect(combineDateTime('2025-03-12', '09:30')).toBe('2025-03-12T09:30:00')
    expect(combineDateTime(new Date(2025, 2, 12, 23), '07:00')).toBe('2025-03-12T07:00:00')
    expect(combineDateTime('2025-02-30', '09:30')).toBeNull()
    expect(combineDateTime('2025-03-12', 'xx')).toBeNull()
  })

  it('sends the inclusive last day as T23:59:59', () => {
    expect(endOfDayLocalDateTime('2025-03-12')).toBe('2025-03-12T23:59:59')
    expect(endOfDayLocalDateTime(new Date(2025, 2, 12, 8))).toBe('2025-03-12T23:59:59')
    expect(() => endOfDayLocalDateTime('nope')).toThrow(RangeError)
  })
})
