import type { AccountRole, TokenResponse } from '@/api/types'

export const SESSION_STORAGE_KEY = 'gestionale.session'

/** Dispatched on `window` when the session ends because the token expired or a 401 arrived. */
export const SESSION_EXPIRED_EVENT = 'gestionale:session-expired'

export interface Session {
  accessToken: string
  /** Epoch milliseconds. */
  expiresAt: number
  studioId: string
  role: AccountRole
  displayName: string
}

/** Reads `exp` (seconds) from a JWT payload without verifying it. */
export function jwtExpiry(token: string): number | null {
  const payload = token.split('.')[1]
  if (!payload) return null
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const json = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as unknown
    const exp = (json as { exp?: unknown }).exp
    return typeof exp === 'number' ? exp * 1000 : null
  } catch {
    return null
  }
}

export function sessionFromToken(response: TokenResponse, now: number = Date.now()): Session {
  return {
    accessToken: response.accessToken,
    expiresAt: jwtExpiry(response.accessToken) ?? now + response.expiresInSeconds * 1000,
    studioId: response.studioId,
    role: response.role === 'admin' ? 'admin' : 'user',
    displayName: response.displayName,
  }
}

function isSession(value: unknown): value is Session {
  const s = value as Partial<Session> | null
  return (
    !!s &&
    typeof s.accessToken === 'string' &&
    typeof s.expiresAt === 'number' &&
    typeof s.displayName === 'string'
  )
}

export function isExpired(session: Session, now: number = Date.now()): boolean {
  return session.expiresAt <= now
}

/** The stored session, or `null` when missing, malformed or expired. */
export function loadSession(now: number = Date.now()): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (!isSession(parsed) || isExpired(parsed, now)) return null
    return parsed
  } catch {
    return null
  }
}

export function saveSession(session: Session): void {
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session))
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY)
  } catch {
    // storage unavailable
  }
}

/** Clears the stored session and notifies the app (AuthProvider shows the toast and redirects). */
export function expireSession(): void {
  const hadSession = localStorage.getItem(SESSION_STORAGE_KEY) !== null
  clearSession()
  if (hadSession) window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT))
}
