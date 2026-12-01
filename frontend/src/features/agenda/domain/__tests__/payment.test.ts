import {
  DEFAULT_PAYMENT_METHOD,
  defaultsToBlack,
  isPaymentMethod,
  PAYMENT_METHODS,
  paymentMethodLabel,
} from '../payment'

describe('payment methods', () => {
  it('lists the backend enum with the Italian labels', () => {
    expect(PAYMENT_METHODS.map(paymentMethodLabel)).toEqual([
      'Contanti',
      'Carta',
      'Bonifico',
      'Altro',
    ])
    expect(DEFAULT_PAYMENT_METHOD).toBe('CASH')
  })

  it('defaults cash to "nero" and every other method to "bianco" (Swift)', () => {
    expect(PAYMENT_METHODS.filter(defaultsToBlack)).toEqual(['CASH'])
  })

  it('rejects the Swift-only methods', () => {
    expect(isPaymentMethod('CARD')).toBe(true)
    expect(isPaymentMethod('PAYPAL')).toBe(false)
    expect(isPaymentMethod('STRIPE')).toBe(false)
  })
})
