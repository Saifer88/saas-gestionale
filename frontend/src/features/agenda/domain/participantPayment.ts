/**
 * What a session participant pays and whether it is settled.
 *
 * - Package users pay nothing for the single lesson: the package purchase already counted as
 *   income, so they are always "paid" (derived, never written back as `paid`).
 * - Direct payers pay the agreed `priceCents`; `paid` is the stored flag.
 */
import type { SessionParticipant } from '@/api/types'

export interface ParticipantPayment {
  viaPackage: boolean
  paid: boolean
  priceCents: number
}

export function participantPayment(
  participant: Pick<SessionParticipant, 'packageId' | 'paid' | 'priceCents'>,
): ParticipantPayment {
  const viaPackage = participant.packageId !== null
  return {
    viaPackage,
    paid: viaPackage || participant.paid,
    priceCents: viaPackage ? 0 : participant.priceCents,
  }
}

/** Summary of a session for compact views: direct total, every participant settled. */
export function sessionPayment(participants: readonly SessionParticipant[]) {
  const payments = participants.map(participantPayment)
  return {
    directCents: payments.reduce((sum, p) => sum + p.priceCents, 0),
    hasDirect: payments.some((p) => !p.viaPackage),
    allPaid: payments.length > 0 && payments.every((p) => p.paid),
  }
}
