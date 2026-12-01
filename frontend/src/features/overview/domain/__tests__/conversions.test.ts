import type { ConversionParams } from '@/api/types'
import { cardSteps, convert, stripeSteps, transactionFee, whiteSteps } from '../conversions'

const params: ConversionParams = {
  rivalsaBps: 400,
  coefficientBps: 7800,
  inpsRateBps: 2607,
  taxRateBps: 500,
  cardFeeBps: 140,
  cardFeeFixedCents: 10,
  stripeFeeBps: 150,
  stripeFeeFixedCents: 25,
}

describe('conversions', () => {
  // Golden vectors shared with the backend OverviewTaxCalculatorTest (gross → white, card, stripe).
  it.each([
    [60_000, 44_226, 43_376, 43_301],
    [45_000, 33_169, 32_529, 32_469],
    [6_000, 4_423, 4_329, 4_308],
    [4_000, 2_948, 2_882, 2_863],
  ])('converts %i cents', (gross, white, card, stripe) => {
    const row = convert(gross, params)
    expect(row.cashCents).toBe(gross)
    expect(row.white.result).toBe(white)
    expect(row.card.result).toBe(card)
    expect(row.stripe.result).toBe(stripe)
  })

  it('exposes the steps of 600 € (hand computed)', () => {
    expect(whiteSteps(60_000, params)).toEqual({
      gross: 60_000,
      rivalsa: 2_400,
      taxable: 44_928,
      inps: 11_713,
      tax: 1_661,
      result: 44_226,
    })
    expect(cardSteps(60_000, params).fee).toBe(850)
    expect(stripeSteps(60_000, params).fee).toBe(925)
  })

  it('rounds fees half-up', () => {
    expect(transactionFee(60_000, 140, 10)).toBe(850)
    expect(transactionFee(4_001, 150, 25)).toBe(85)
    expect(transactionFee(3_571, 140, 10)).toBe(60)
    expect(transactionFee(3_370, 150, 25)).toBe(76)
  })

  it('is zero for a non-positive gross', () => {
    expect(convert(0, params).white.result).toBe(0)
    expect(convert(-500, params).card.result).toBe(0)
    expect(convert(Number.NaN, params).stripe.result).toBe(0)
  })
})
