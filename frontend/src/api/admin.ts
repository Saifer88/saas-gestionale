import { apiFetch } from './http'
import type {
  AdminAccount,
  AdminAccountCreate,
  AdminAccountCreated,
  AdminAccountUpdate,
  AdminStatusFilter,
  AdminStudio,
  AdminStudioDraft,
  AccountRole,
  TemporaryPassword,
  Uuid,
} from './types'

export const adminKeys = {
  all: ['admin'] as const,
  accounts: () => [...adminKeys.all, 'accounts'] as const,
  accountList: (filter: AccountFilter) => [...adminKeys.accounts(), 'list', filter] as const,
  studios: () => [...adminKeys.all, 'studios'] as const,
  studioList: (status: AdminStatusFilter) => [...adminKeys.studios(), 'list', status] as const,
}

export interface AccountFilter {
  q?: string
  status?: AdminStatusFilter
  studioId?: Uuid
  role?: AccountRole
}

const accountPath = (id: Uuid) => `/admin/accounts/${encodeURIComponent(id)}`
const studioPath = (id: Uuid) => `/admin/studios/${encodeURIComponent(id)}`

/** `GET /api/admin/accounts` — accounts of every studio, sorted by display name. */
export function listAdminAccounts(
  filter: AccountFilter = {},
  signal?: AbortSignal,
): Promise<AdminAccount[]> {
  return apiFetch<AdminAccount[]>('/admin/accounts', { query: { ...filter }, signal })
}

/** `POST /api/admin/accounts` → 201 with the one-time temporary password. */
export function createAdminAccount(draft: AdminAccountCreate): Promise<AdminAccountCreated> {
  return apiFetch<AdminAccountCreated>('/admin/accounts', { method: 'POST', body: draft })
}

/** `PUT /api/admin/accounts/{id}`. */
export function updateAdminAccount(id: Uuid, draft: AdminAccountUpdate): Promise<AdminAccount> {
  return apiFetch<AdminAccount>(accountPath(id), { method: 'PUT', body: draft })
}

/** `POST /api/admin/accounts/{id}/deactivate` (idempotent). */
export function deactivateAdminAccount(id: Uuid): Promise<AdminAccount> {
  return apiFetch<AdminAccount>(`${accountPath(id)}/deactivate`, { method: 'POST' })
}

/** `POST /api/admin/accounts/{id}/reactivate` (idempotent). */
export function reactivateAdminAccount(id: Uuid): Promise<AdminAccount> {
  return apiFetch<AdminAccount>(`${accountPath(id)}/reactivate`, { method: 'POST' })
}

/** `POST /api/admin/accounts/{id}/reset-password` → a new temporary password, change forced. */
export function resetAdminAccountPassword(id: Uuid): Promise<TemporaryPassword> {
  return apiFetch<TemporaryPassword>(`${accountPath(id)}/reset-password`, { method: 'POST' })
}

/** `GET /api/admin/studios` — default `status=active`, sorted by name. */
export function listAdminStudios(
  status: AdminStatusFilter = 'active',
  signal?: AbortSignal,
): Promise<AdminStudio[]> {
  return apiFetch<AdminStudio[]>('/admin/studios', { query: { status }, signal })
}

/** `POST /api/admin/studios` → 201. */
export function createAdminStudio(draft: AdminStudioDraft): Promise<AdminStudio> {
  return apiFetch<AdminStudio>('/admin/studios', { method: 'POST', body: draft })
}

/** `PUT /api/admin/studios/{id}`. */
export function updateAdminStudio(id: Uuid, draft: AdminStudioDraft): Promise<AdminStudio> {
  return apiFetch<AdminStudio>(studioPath(id), { method: 'PUT', body: draft })
}

/** `POST /api/admin/studios/{id}/deactivate` (idempotent). */
export function deactivateAdminStudio(id: Uuid): Promise<AdminStudio> {
  return apiFetch<AdminStudio>(`${studioPath(id)}/deactivate`, { method: 'POST' })
}

/** `POST /api/admin/studios/{id}/reactivate` (idempotent). */
export function reactivateAdminStudio(id: Uuid): Promise<AdminStudio> {
  return apiFetch<AdminStudio>(`${studioPath(id)}/reactivate`, { method: 'POST' })
}
