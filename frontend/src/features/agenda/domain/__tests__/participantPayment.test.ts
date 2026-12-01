import type { SessionParticipant } from '@/api/types'
import { participantPayment, sessionPayment } from '../participantPayment'

const participant = (overrides: Partial<SessionParticipant> = {}): SessionParticipant => ({
  id: 'p1',
  sessionId: 's1',
  clientId: 'c1',
  packageId: null,
  priceCents: 3500,
  paid: false,
  black: false,
  paymentMethod: 'CASH',
  ...overrides,
})

describe('participantPayment', () => {
  it('a direct payer pays the agreed price and keeps the stored paid flag', () => {
    expect(participantPayment(participant())).toEqual({
      viaPackage: false,
      paid: false,
      priceCents: 3500,
    })
    expect(participantPayment(participant({ paid: true })).paid).toBe(true)
  })

  it('a package user is always paid and pays nothing for the lesson', () => {
    expect(participantPayment(participant({ packageId: 'pk1', paid: false }))).toEqual({
      viaPackage: true,
      paid: true,
      priceCents: 0,
    })
  })
})

describe('sessionPayment', () => {
  it('sums direct prices and reports whether everyone is settled', () => {
    expect(sessionPayment([participant(), participant({ id: 'p2', packageId: 'pk1' })])).toEqual({
      directCents: 3500,
      hasDirect: true,
      allPaid: false,
    })
    expect(sessionPayment([participant({ packageId: 'pk1' })])).toEqual({
      directCents: 0,
      hasDirect: false,
      allPaid: true,
    })
    expect(sessionPayment([]).allPaid).toBe(false)
  })
})
