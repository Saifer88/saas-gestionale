import { apiFetch } from './http'
import type { ChangePasswordRequest, LoginRequest, TokenResponse } from './types'

/** `POST /api/auth/login` (public). */
export function login(request: LoginRequest): Promise<TokenResponse> {
  return apiFetch<TokenResponse>('/auth/login', { method: 'POST', body: request, auth: false })
}

/** `POST /api/auth/change-password` → 204. */
export function changePassword(request: ChangePasswordRequest): Promise<void> {
  return apiFetch<undefined>('/auth/change-password', { method: 'POST', body: request })
}
