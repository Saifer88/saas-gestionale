/**
 * Payment methods of the backend enum (`PaymentMethod`) with the Swift accounting default
 * (`PaymentMethod.defaultsToBlack`: cash is "in nero" unless changed). Swift Stripe/PayPal do
 * not exist on the backend (still open in BACKEND_GAPS.md).
 */
import i18n from 'i18next'
import type { PaymentMethod } from '@/api/types'

export const PAYMENT_METHODS = [
  'CASH',
  'CARD',
  'TRANSFER',
  'OTHER',
] as const satisfies readonly PaymentMethod[]

export const DEFAULT_PAYMENT_METHOD: PaymentMethod = 'CASH'

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === 'string' && (PAYMENT_METHODS as readonly string[]).includes(value)
}

/** Swift `defaultsToBlack`: cash → true, every other method → false. */
export function defaultsToBlack(method: PaymentMethod): boolean {
  return method === 'CASH'
}

/** "Contanti" / "Carta" / "Bonifico" / "Altro". */
export function paymentMethodLabel(method: PaymentMethod): string {
  return i18n.t(`common:paymentMethods.${method}`)
}
