import { apiFetch } from './http'
import type { ChangePasswordRequest, LoginRequest, TokenResponse } from './types'

/** `POST /api/auth/login` (public). */
export function login(request: LoginRequest): Promise<TokenResponse> {
  return apiFetch<TokenResponse>('/auth/login', { method: 'POST', body: request, auth: false })
}

/**
 * `POST /api/auth/change-password` → 200 with a fresh token: the old one is revoked by the
 * change itself (token version), so the caller must store the returned session.
 */
export function changePassword(request: ChangePasswordRequest): Promise<TokenResponse> {
  return apiFetch<TokenResponse>('/auth/change-password', { method: 'POST', body: request })
}
