import type { AccountRole, TokenResponse } from '@/api/types'

export const SESSION_STORAGE_KEY = 'gestionale.session'

/** Dispatched on `window` when the session ends because the token expired or a 401 arrived. */
export const SESSION_EXPIRED_EVENT = 'gestionale:session-expired'
/** Dispatched after a remembered session receives a fresh access token. */
export const SESSION_UPDATED_EVENT = 'gestionale:session-updated'

/** Dispatched on `window` when the backend answers 403 `PASSWORD_CHANGE_REQUIRED`. */
export const PASSWORD_CHANGE_EVENT = 'gestionale:password-change-required'
/** `ApiError.code` of a request made with a temporary-password token. */
export const PASSWORD_CHANGE_REQUIRED = 'PASSWORD_CHANGE_REQUIRED'

export interface Session {
  accessToken: string
  /** Epoch milliseconds. */
  expiresAt: number
  /** Opaque persistent credential, absent for ordinary logins. */
  refreshToken: string | null
  studioId: string
  role: AccountRole
  displayName: string
  /** Temporary password: the app only allows the "set your password" screen. */
  mustChangePassword: boolean
}

function jwtClaims(token: string): Record<string, unknown> | null {
  const payload = token.split('.')[1]
  if (!payload) return null
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const json = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as unknown
    return json && typeof json === 'object' ? (json as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Reads `exp` (seconds) from a JWT payload without verifying it. */
export function jwtExpiry(token: string): number | null {
  const exp = jwtClaims(token)?.exp
  return typeof exp === 'number' ? exp * 1000 : null
}

/** The account id (`sub`) of the session's token, or `null` when unreadable. */
export function sessionAccountId(session: Session): string | null {
  const sub = jwtClaims(session.accessToken)?.sub
  return typeof sub === 'string' ? sub : null
}

/** The account email (`upn`) of the session's token, or `null` when unreadable. */
export function sessionEmail(session: Session): string | null {
  const upn = jwtClaims(session.accessToken)?.upn
  return typeof upn === 'string' ? upn : null
}

export function sessionFromToken(response: TokenResponse, now: number = Date.now()): Session {
  return {
    accessToken: response.accessToken,
    expiresAt: jwtExpiry(response.accessToken) ?? now + response.expiresInSeconds * 1000,
    refreshToken: response.refreshToken ?? null,
    studioId: response.studioId,
    role: response.role === 'admin' ? 'admin' : 'user',
    displayName: response.displayName,
    mustChangePassword: response.mustChangePassword,
  }
}

function isSession(
  value: unknown,
): value is Omit<Session, 'mustChangePassword' | 'refreshToken'> &
  Partial<Pick<Session, 'mustChangePassword' | 'refreshToken'>> {
  if (!value || typeof value !== 'object') return false
  const s = value as Record<string, unknown>
  return (
    typeof s.accessToken === 'string' &&
    typeof s.expiresAt === 'number' &&
    (typeof s.refreshToken === 'string' || s.refreshToken === null || s.refreshToken === undefined) &&
    typeof s.displayName === 'string'
  )
}

export function isExpired(session: Pick<Session, 'expiresAt'>, now: number = Date.now()): boolean {
  return session.expiresAt <= now
}

/** The stored session, or `null` when missing, malformed or expired. */
export function loadSession(now: number = Date.now()): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (!isSession(parsed)) return null
    const session = {
      ...parsed,
      refreshToken: parsed.refreshToken ?? null,
      mustChangePassword: parsed.mustChangePassword === true,
    }
    if (isExpired(session, now) && !session.refreshToken) return null
    return session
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
/**
 * The backend refused a request because the token is a temporary-password one: flags the stored
 * session and notifies the app (AuthProvider reloads it, RequireAuth shows the forced screen).
 */
export function requirePasswordChange(): void {
  const session = loadSession()
  if (!session || session.mustChangePassword) return
  saveSession({ ...session, mustChangePassword: true })
  window.dispatchEvent(new CustomEvent(PASSWORD_CHANGE_EVENT))
}
