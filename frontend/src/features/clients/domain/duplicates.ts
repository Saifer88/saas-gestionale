/**
 * Possible-duplicate check: port of Swift `ClientRepository.hasDuplicate`
 * (paola_gestionale/Sources/PaolaCore/ClientRepository.swift). Runs over the whole
 * anagrafica (`status=all`, archived included), excluding the client being edited.
 */
import type { Uuid } from '@/api/types'
import { key, phone } from '@/lib/text'

export interface DuplicateCandidate {
  id: Uuid
  firstName: string
  lastName: string
  phone: string
  email: string
}

type DraftContact = Pick<DuplicateCandidate, 'firstName' | 'lastName' | 'phone' | 'email'>

/** Clients with the same name (first + last), or the same phone digits, or the same email. */
export function findDuplicates<T extends DuplicateCandidate>(
  draft: DraftContact,
  clients: readonly T[],
  excludingId?: Uuid | null,
): T[] {
  const firstName = key(draft.firstName)
  const lastName = key(draft.lastName)
  const phoneKey = phone(draft.phone)
  const email = key(draft.email)
  return clients.filter((existing) => {
    if (excludingId && existing.id === excludingId) return false
    const sameName = key(existing.firstName) === firstName && key(existing.lastName) === lastName
    const samePhone = phoneKey !== '' && phone(existing.phone) === phoneKey
    const sameEmail = email !== '' && key(existing.email) === email
    return sameName || samePhone || sameEmail
  })
}

export function hasDuplicate(
  draft: DraftContact,
  clients: readonly DuplicateCandidate[],
  excludingId?: Uuid | null,
): boolean {
  return findDuplicates(draft, clients, excludingId).length > 0
}
