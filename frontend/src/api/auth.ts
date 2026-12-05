import { apiFetch } from './http'
import { ApiRequestError } from './http'
import {
  expireSession,
  loadSession,
  saveSession,
  SESSION_UPDATED_EVENT,
  sessionFromToken,
} from '@/auth/session'
import type {
  ChangePasswordRequest,
  LoginRequest,
  RefreshTokenRequest,
  TokenResponse,
} from './types'

/** `POST /api/auth/login` (public). */
export function login(request: LoginRequest): Promise<TokenResponse> {
  return apiFetch<TokenResponse>('/auth/login', { method: 'POST', body: request, auth: false })
}

export function refresh(request: RefreshTokenRequest): Promise<TokenResponse> {
  return apiFetch<TokenResponse>('/auth/refresh', { method: 'POST', body: request, auth: false })
}

export async function refreshRememberedSession(): Promise<boolean> {
  const session = loadSession()
  if (!session?.refreshToken) return false
  try {
    const response = await refresh({ refreshToken: session.refreshToken })
    saveSession(sessionFromToken(response))
    window.dispatchEvent(new CustomEvent(SESSION_UPDATED_EVENT))
    return true
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      expireSession()
      return false
    }
    throw error
  }
}

export function revokeSession(refreshToken: string): Promise<void> {
  return apiFetch<undefined>('/auth/logout', {
    method: 'POST',
    body: { refreshToken },
    auth: false,
  })
}

/**
 * `POST /api/auth/change-password` → 200 with a fresh token: the old one is revoked by the
 * change itself (token version), so the caller must store the returned session.
 */
export function changePassword(request: ChangePasswordRequest): Promise<TokenResponse> {
  const session = loadSession()
  return apiFetch<TokenResponse>('/auth/change-password', {
    method: 'POST',
    body: { ...request, refreshToken: session?.refreshToken ?? undefined },
  })
}
