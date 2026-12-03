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
      'Stripe',
      'PayPal',
    ])
    expect(DEFAULT_PAYMENT_METHOD).toBe('CASH')
  })

  it('defaults cash to "nero" and every other method to "bianco" (Swift)', () => {
    expect(PAYMENT_METHODS.filter(defaultsToBlack)).toEqual(['CASH'])
  })

  it('accepts API payment methods, not raw Swift or unknown tokens', () => {
    expect(isPaymentMethod('CARD')).toBe(true)
    expect(isPaymentMethod('STRIPE')).toBe(true)
    expect(isPaymentMethod('PAYPAL')).toBe(true)
    expect(isPaymentMethod('bankTransfer')).toBe(false)
    expect(isPaymentMethod('unknown')).toBe(false)
  })
})
