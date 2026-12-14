import { describe, expect, it } from 'vitest'
import { breakEvenHue, daysInMonthOf } from '../breakEven'

describe('breakEvenHue', () => {
  it('goes from green through yellow to red, lingering on green', () => {
    expect(breakEvenHue(1, 31)).toBe(140)
    expect(breakEvenHue(16, 31)).toBe(105)
    expect(breakEvenHue(25, 31)).toBe(50)
    expect(breakEvenHue(31, 31)).toBe(0)
  })

  it('knows the length of the month', () => {
    expect(daysInMonthOf('2038-02-09')).toBe(28)
    expect(daysInMonthOf('2038-12-31')).toBe(31)
  })
})
