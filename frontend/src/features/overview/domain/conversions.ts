/**
 * Gross → net conversions of the Panoramica (Swift `ConversionRates`), same formulas and
 * rounding as the backend `OverviewTaxCalculator`: percentages are basis points from
 * `Overview.conversions.params`, every rounding is half-up to the cent, and `imposte` uses the
 * unrounded INPS. Integer arithmetic only (BigInt), so no floating point rounding errors.
 */
import type { ConversionParams } from '@/api/types'

const BPS = 10_000n

/** Steps of the white ("Bianco") conversion, in cents. */
export interface WhiteSteps {
  gross: number
  /** `gross − round(gross × (1 − rivalsa))`. */
  rivalsa: number
  /** `round(gross × (1 − rivalsa) × coefficient)`. */
  taxable: number
  inps: number
  tax: number
  /** `round(gross × (1 − rivalsa)) − inps − tax`. */
  result: number
}

export interface ConversionSteps extends WhiteSteps {
  fee: number
}

/** `round(numerator / denominator)`, half-up, for a non-negative numerator. */
function roundDiv(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n)
}

/** `round(gross × bps / 10 000) + fixed` (Swift `TransactionFee`). */
export function transactionFee(gross: number, bps: number, fixedCents: number): number {
  return Number(roundDiv(BigInt(gross) * BigInt(bps), BPS)) + fixedCents
}

/** Steps of the white conversion; all zero for a non-positive gross. */
export function whiteSteps(grossCents: number, params: ConversionParams): WhiteSteps {
  if (!Number.isFinite(grossCents) || grossCents <= 0) {
    return { gross: 0, rivalsa: 0, taxable: 0, inps: 0, tax: 0, result: 0 }
  }
  const gross = BigInt(Math.round(grossCents))
  const keep = BPS - BigInt(params.rivalsaBps)
  const coefficient = BigInt(params.coefficientBps)
  const inpsRate = BigInt(params.inpsRateBps)
  const taxRate = BigInt(params.taxRateBps)
  // Exact values as fractions: base /10^4, taxable /10^8, inps /10^12, tax /10^16.
  const base = roundDiv(gross * keep, BPS)
  const taxable = roundDiv(gross * keep * coefficient, BPS ** 2n)
  const inps = roundDiv(gross * keep * coefficient * inpsRate, BPS ** 3n)
  const tax = roundDiv(gross * keep * coefficient * (BPS - inpsRate) * taxRate, BPS ** 4n)
  return {
    gross: Number(gross),
    rivalsa: Number(gross - base),
    taxable: Number(taxable),
    inps: Number(inps),
    tax: Number(tax),
    result: Number(base - inps - tax),
  }
}

/** White conversion minus a fee (card or Stripe). */
export function feeSteps(
  grossCents: number,
  params: ConversionParams,
  bps: number,
  fixedCents: number,
): ConversionSteps {
  const white = whiteSteps(grossCents, params)
  if (white.gross <= 0) return { ...white, fee: 0 }
  const fee = transactionFee(white.gross, bps, fixedCents)
  return { ...white, fee, result: white.result - fee }
}

export const cardSteps = (grossCents: number, params: ConversionParams) =>
  feeSteps(grossCents, params, params.cardFeeBps, params.cardFeeFixedCents)

export const stripeSteps = (grossCents: number, params: ConversionParams) =>
  feeSteps(grossCents, params, params.stripeFeeBps, params.stripeFeeFixedCents)

/** The four columns of a conversion row. */
export function convert(grossCents: number, params: ConversionParams) {
  const gross = Number.isFinite(grossCents) ? Math.max(0, Math.round(grossCents)) : 0
  return {
    grossCents: gross,
    cashCents: gross,
    white: whiteSteps(gross, params),
    card: cardSteps(gross, params),
    stripe: stripeSteps(gross, params),
  }
}
