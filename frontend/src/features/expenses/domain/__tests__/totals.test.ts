import type { ExpenseLike } from '../totals'
import {
  currentMonthWindow,
  recurringOccurrences,
  summarize,
  total,
  totalPersonal,
  totalTaxPayments,
  yearToDateWindow,
} from '../totals'
import { isAutomaticFee } from '../fees'

// "Today" is 15 May 2025: the month window is May, the year window Jan..May.
const now = new Date(2025, 4, 15, 10, 30)
const month = currentMonthWindow(now)
const year = yearToDateWindow(now)

const oneTime = (
  date: string,
  amountCents: number,
  personal = false,
  taxPayment = false,
): ExpenseLike => ({
  date,
  amountCents,
  kind: 'ONE_TIME',
  personal,
  taxPayment,
})
const recurring = (
  date: string,
  amountCents: number,
  personal = false,
  taxPayment = false,
): ExpenseLike => ({
  date,
  amountCents,
  kind: 'RECURRING',
  personal,
  taxPayment,
})

describe('windows', () => {
  it('month window is [first of month, first of next month)', () => {
    expect(month.from).toEqual(new Date(2025, 4, 1))
    expect(month.to).toEqual(new Date(2025, 5, 1))
  })

  it('year window starts on 1 January and stops at the end of the current month', () => {
    expect(year.from).toEqual(new Date(2025, 0, 1))
    expect(year.to).toEqual(new Date(2025, 5, 1))
  })

  it('December: the year window ends on 1 January of the next year', () => {
    const december = yearToDateWindow(new Date(2025, 11, 31, 23, 59))
    expect(december.to).toEqual(new Date(2026, 0, 1))
  })
})

describe('recurringOccurrences', () => {
  it('a recurring expense started last year counts every month from January to the current one', () => {
    const rent = recurring('2024-03-20T00:00:00', 65000)
    expect(recurringOccurrences(rent, year.from, year.to)).toBe(5)
    expect(recurringOccurrences(rent, month.from, month.to)).toBe(1)
  })

  it('starts from the first of the month of its date, even when the date is mid-month', () => {
    const software = recurring('2025-03-28T00:00:00', 2900)
    // March, April, May.
    expect(recurringOccurrences(software, year.from, year.to)).toBe(3)
  })

  it('a recurring expense starting next month counts 0', () => {
    const future = recurring('2025-06-01T00:00:00', 1000)
    expect(recurringOccurrences(future, month.from, month.to)).toBe(0)
    expect(recurringOccurrences(future, year.from, year.to)).toBe(0)
  })

  it('counts only first-of-month instants inside [from, to)', () => {
    const rent = recurring('2024-01-01T00:00:00', 100)
    // From the 2nd of May: the 1st of May is outside, the 1st of June is the end (excluded).
    expect(recurringOccurrences(rent, new Date(2025, 4, 2), new Date(2025, 5, 1))).toBe(0)
    expect(recurringOccurrences(rent, new Date(2025, 4, 2), new Date(2025, 5, 1, 0, 0, 1))).toBe(1)
    expect(recurringOccurrences(rent, month.to, month.from)).toBe(0)
  })
})

describe('recurringOccurrences with endDate', () => {
  const withEnd = (date: string, endDate: string | null): ExpenseLike => ({
    ...recurring(date, 100),
    endDate,
  })
  it('no end date counts like before', () => {
    expect(recurringOccurrences(withEnd('2025-01-10T00:00:00', null), year.from, year.to)).toBe(5)
  })
  it('an end mid-month counts that month and not the next', () => {
    const e = withEnd('2025-01-10T00:00:00', '2025-03-15')
    expect(recurringOccurrences(e, year.from, year.to)).toBe(3)
  })
  it('an end on the first of the month counts that month', () => {
    const e = withEnd('2025-01-10T00:00:00', '2025-03-01')
    expect(recurringOccurrences(e, year.from, year.to)).toBe(3)
  })
  it('an end before the start month counts 0', () => {
    const e = withEnd('2025-03-10T00:00:00', '2025-02-20')
    expect(recurringOccurrences(e, year.from, year.to)).toBe(0)
  })
  it('an end inside the window truncates month and year totals', () => {
    const e = withEnd('2024-01-10T00:00:00', '2025-02-10')
    expect(recurringOccurrences(e, month.from, month.to)).toBe(0)
    expect(recurringOccurrences(e, year.from, year.to)).toBe(2)
  })
  it('an end after now equals "mai"', () => {
    const e = withEnd('2025-01-10T00:00:00', '2030-12-31')
    expect(recurringOccurrences(e, year.from, year.to)).toBe(5)
  })
  it('summarize honors an ended personal recurring expense', () => {
    const e: ExpenseLike = {
      ...recurring('2025-01-01T00:00:00', 1500, true),
      endDate: '2025-03-31',
    }
    expect(summarize([e], now)).toEqual({
      business: { month: 0, year: 0 },
      personal: { month: 0, year: 1500 * 3 },
      taxPayments: { month: 0, year: 0 },
    })
  })
})
describe('total / totalPersonal', () => {
  const expenses: ExpenseLike[] = [
    recurring('2024-01-10T00:00:00', 65000), // business, 5 months this year
    recurring('2025-02-01T00:00:00', 1500, true), // personal, Feb..May = 4
    oneTime('2025-05-03T11:00:00', 18990), // business, May
    oneTime('2025-04-20T00:00:00', 35000), // business, April
    oneTime('2025-05-08T15:00:00', 7990, true), // personal, May
    oneTime('2024-12-05T00:00:00', 45000), // last year: never counted
    oneTime('2025-07-01T00:00:00', 9999), // future month: not in the year total
  ]

  it('excludes personal expenses from the business total', () => {
    expect(total(expenses, month.from, month.to)).toBe(65000 + 18990)
    expect(total(expenses, year.from, year.to)).toBe(65000 * 5 + 18990 + 35000)
  })

  it('sums personal expenses apart', () => {
    expect(totalPersonal(expenses, month.from, month.to)).toBe(1500 + 7990)
    expect(totalPersonal(expenses, year.from, year.to)).toBe(1500 * 4 + 7990)
  })

  it('keeps paid taxes out of business and personal spending, but totals them by payment date', () => {
    const taxPayment = oneTime('2025-05-09T12:00:00', 12_500, false, true)
    const all = [...expenses, taxPayment]
    expect(total(all, month.from, month.to)).toBe(65000 + 18990)
    expect(totalPersonal(all, month.from, month.to)).toBe(1500 + 7990)
    expect(totalTaxPayments(all, month.from, month.to)).toBe(12_500)
    expect(totalTaxPayments(all, year.from, year.to)).toBe(12_500)
  })

  it('a one-time expense on the first of the month at midnight is in that month', () => {
    const atStart = [oneTime('2025-05-01T00:00:00', 100)]
    expect(total(atStart, month.from, month.to)).toBe(100)
    const atNextMonth = [oneTime('2025-06-01T00:00:00', 100)]
    expect(total(atNextMonth, month.from, month.to)).toBe(0)
    const lastSecondOfApril = [oneTime('2025-04-30T23:59:59', 100)]
    expect(total(lastSecondOfApril, month.from, month.to)).toBe(0)
    expect(total(lastSecondOfApril, year.from, year.to)).toBe(100)
  })

  it('summarize returns month and year for both columns', () => {
    expect(summarize(expenses, now)).toEqual({
      business: { month: 65000 + 18990, year: 65000 * 5 + 18990 + 35000 },
      personal: { month: 1500 + 7990, year: 1500 * 4 + 7990 },
      taxPayments: { month: 0, year: 0 },
    })
    expect(summarize([], now)).toEqual({
      business: { month: 0, year: 0 },
      personal: { month: 0, year: 0 },
      taxPayments: { month: 0, year: 0 },
    })
  })
})

describe('isAutomaticFee', () => {
  it('matches the fee prefix case-insensitively', () => {
    expect(isAutomaticFee({ sourceKey: 'expense:fee:session:a:b' })).toBe(true)
    expect(isAutomaticFee({ sourceKey: 'EXPENSE:FEE:package:a' })).toBe(true)
    expect(isAutomaticFee({ sourceKey: '' })).toBe(false)
    expect(isAutomaticFee({ sourceKey: 'expense:manual' })).toBe(false)
  })
})
