import { apiFetch } from './http'
import type { LessonPackage, PackagePurchaseDraft, PackageUpdateDraft, Uuid } from './types'

export const packageKeys = {
  all: ['packages'] as const,
  lists: () => [...packageKeys.all, 'list'] as const,
  list: (clientId: Uuid | null) => [...packageKeys.lists(), { clientId }] as const,
  detail: (id: Uuid) => [...packageKeys.all, 'detail', id] as const,
}

const packagePath = (id: Uuid) => `/packages/${encodeURIComponent(id)}`

/**
 * `GET /api/packages[?clientId=]` — packages of the studio (or of one client, 404 when unknown)
 * with derived `usedCredits`/`remainingCredits`, newest purchase first.
 */
export function listPackages(
  clientId: Uuid | null = null,
  signal?: AbortSignal,
): Promise<LessonPackage[]> {
  return apiFetch<LessonPackage[]>('/packages', { query: { clientId }, signal })
}

/** `GET /api/packages/{id}`. */
export function getPackage(id: Uuid, signal?: AbortSignal): Promise<LessonPackage> {
  return apiFetch<LessonPackage>(packagePath(id), { signal })
}

/** `POST /api/packages` → 201 (400 "Il servizio è archiviato."). */
export function purchasePackage(draft: PackagePurchaseDraft): Promise<LessonPackage> {
  return apiFetch<LessonPackage>('/packages', { method: 'POST', body: draft })
}

/** GAP: `PUT /api/packages/{id}` (client, kind and service immutable; capacity ≥ used). */
export function updatePackage(id: Uuid, draft: PackageUpdateDraft): Promise<LessonPackage> {
  return apiFetch<LessonPackage>(packagePath(id), { method: 'PUT', body: draft })
}

/** GAP: `DELETE /api/packages/{id}` → 204; 409 when used or referenced. */
export function deletePackage(id: Uuid): Promise<void> {
  return apiFetch<undefined>(packagePath(id), { method: 'DELETE' })
}
