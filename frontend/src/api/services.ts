import { apiFetch } from './http'
import type {
  ServiceRate,
  ServiceRateDraft,
  TrainingService,
  TrainingServiceDraft,
  Uuid,
} from './types'

export const serviceKeys = {
  all: ['services'] as const,
  list: (includeArchived: boolean) => [...serviceKeys.all, 'list', { includeArchived }] as const,
  detail: (id: Uuid) => [...serviceKeys.all, 'detail', id] as const,
}

const servicePath = (id: Uuid) => `/services/${encodeURIComponent(id)}`
const ratePath = (id: Uuid, rateId: Uuid) =>
  `${servicePath(id)}/rates/${encodeURIComponent(rateId)}`

/** `GET /api/services?includeArchived=` — services with their rates, ordered by name. */
export function listServices(
  includeArchived = false,
  signal?: AbortSignal,
): Promise<TrainingService[]> {
  return apiFetch<TrainingService[]>('/services', { query: { includeArchived }, signal })
}

/** `GET /api/services/{id}` — one service with all its rates (archived included). */
export function getService(id: Uuid, signal?: AbortSignal): Promise<TrainingService> {
  return apiFetch<TrainingService>(servicePath(id), { signal })
}

/** `POST /api/services` → 201 (the created service, without rates). */
export function createService(draft: TrainingServiceDraft): Promise<TrainingService> {
  return apiFetch<TrainingService>('/services', { method: 'POST', body: draft })
}

/** `PUT /api/services/{id}`. */
export function updateService(id: Uuid, draft: TrainingServiceDraft): Promise<TrainingService> {
  return apiFetch<TrainingService>(servicePath(id), { method: 'PUT', body: draft })
}

/** `DELETE /api/services/{id}` → 204 (archive, soft delete). */
export function archiveService(id: Uuid): Promise<void> {
  return apiFetch<undefined>(servicePath(id), { method: 'DELETE' })
}

/** `POST /api/services/{id}/restore` → 204. */
export function restoreService(id: Uuid): Promise<void> {
  return apiFetch<undefined>(`${servicePath(id)}/restore`, { method: 'POST' })
}

/** `POST /api/services/{id}/rates` → 201. */
export function addServiceRate(id: Uuid, draft: ServiceRateDraft): Promise<ServiceRate> {
  return apiFetch<ServiceRate>(`${servicePath(id)}/rates`, { method: 'POST', body: draft })
}

/** `PUT /api/services/{id}/rates/{rateId}`. */
export function updateServiceRate(
  id: Uuid,
  rateId: Uuid,
  draft: ServiceRateDraft,
): Promise<ServiceRate> {
  return apiFetch<ServiceRate>(ratePath(id, rateId), { method: 'PUT', body: draft })
}

/** `DELETE /api/services/{id}/rates/{rateId}` → 204 (archive, soft delete). */
export function archiveServiceRate(id: Uuid, rateId: Uuid): Promise<void> {
  return apiFetch<undefined>(ratePath(id, rateId), { method: 'DELETE' })
}

/** `POST /api/services/{id}/rates/{rateId}/restore` → 204. */
export function restoreServiceRate(id: Uuid, rateId: Uuid): Promise<void> {
  return apiFetch<undefined>(`${ratePath(id, rateId)}/restore`, { method: 'POST' })
}
