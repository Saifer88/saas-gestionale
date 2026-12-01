import { apiFetch } from './http'
import type {
  ClientDetail,
  ClientDraft,
  ClientDraftBody,
  ClientStatusFilter,
  ClientSummary,
  Uuid,
} from './types'

export const clientKeys = {
  all: ['clients'] as const,
  lists: () => [...clientKeys.all, 'list'] as const,
  list: (status: ClientStatusFilter) => [...clientKeys.lists(), status] as const,
  details: () => [...clientKeys.all, 'detail'] as const,
  detail: (id: Uuid) => [...clientKeys.details(), id] as const,
}

/**
 * `GET /api/clients?status=` — `status` is a GAP (the backend ignores it and returns active
 * clients only). Search is done client-side, so `q` is never sent.
 */
export function listClients(
  status: ClientStatusFilter = 'active',
  signal?: AbortSignal,
): Promise<ClientSummary[]> {
  return apiFetch<ClientSummary[]>('/clients', { query: { status }, signal })
}

/** `GET /api/clients/{id}`. */
export function getClient(id: Uuid, signal?: AbortSignal): Promise<ClientDetail> {
  return apiFetch<ClientDetail>(`/clients/${encodeURIComponent(id)}`, { signal })
}

/** `POST /api/clients` → 201 with the created profile. */
export function createClient(draft: ClientDraft | ClientDraftBody): Promise<ClientDetail> {
  return apiFetch<ClientDetail>('/clients', { method: 'POST', body: draft })
}

/** `PUT /api/clients/{id}`. */
export function updateClient(
  id: Uuid,
  draft: ClientDraft | ClientDraftBody,
): Promise<ClientDetail> {
  return apiFetch<ClientDetail>(`/clients/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: draft,
  })
}

/** `DELETE /api/clients/{id}` — archives (soft delete) → 204. */
export function archiveClient(id: Uuid): Promise<void> {
  return apiFetch<undefined>(`/clients/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

/** `POST /api/clients/{id}/restore` → 204 (no body: see BACKEND_GAPS.md about @Consumes). */
export function restoreClient(id: Uuid): Promise<void> {
  return apiFetch<undefined>(`/clients/${encodeURIComponent(id)}/restore`, { method: 'POST' })
}
