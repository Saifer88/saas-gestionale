import { apiFetch } from './http'
import type { ClientBalance, UnpaidLesson, Uuid } from './types'

export const paymentKeys = {
  all: ['payments'] as const,
  unpaid: (clientId: Uuid) => [...paymentKeys.all, 'unpaid', clientId] as const,
}

/** `GET /api/payments/clients/{id}/unpaid` — completed single lessons not paid yet, oldest first. */
export function listUnpaidLessons(clientId: Uuid, signal?: AbortSignal): Promise<UnpaidLesson[]> {
  return apiFetch<UnpaidLesson[]>(`/payments/clients/${encodeURIComponent(clientId)}/unpaid`, {
    signal,
  })
}

/**
 * `POST /api/payments/clients/{id}/settle` — sets `paid` on the given participant rows
 * (completed single lessons of the client); answers the new balance.
 */
export function settleLessons(clientId: Uuid, participantIds: Uuid[]): Promise<ClientBalance> {
  return apiFetch<ClientBalance>(`/payments/clients/${encodeURIComponent(clientId)}/settle`, {
    method: 'POST',
    body: { participantIds },
  })
}
