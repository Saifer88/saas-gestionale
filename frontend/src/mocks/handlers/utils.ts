import { delay, HttpResponse } from 'msw'
import type { ApiError } from '@/api/types'
import { formatLocalDateTime } from '@/lib/dates'

/** Matches any origin (page origin in the browser, jsdom origin in Vitest). */
export const API = '*/api'

function latencyRange(): [number, number] {
  const raw = import.meta.env.VITE_MOCK_LATENCY_MS ?? '0'
  const [min = 0, max = min] = raw.split('-').map((part) => Number(part.trim()) || 0)
  return [Math.max(0, min), Math.max(min, max)]
}

/** Simulated network latency from `VITE_MOCK_LATENCY_MS` (`"150-400"`, `"0"`). */
export async function latency(): Promise<void> {
  const [min, max] = latencyRange()
  if (max <= 0) return
  await delay(Math.round(min + Math.random() * (max - min)))
}

export function apiError(
  status: number,
  error: string,
  message: string,
  details: string[] = [],
  code?: string,
) {
  const body: ApiError = {
    status,
    error,
    message,
    details,
    timestamp: formatLocalDateTime(new Date()),
    ...(code ? { code } : {}),
  }
  return HttpResponse.json(body, { status })
}

/** Mirrors `ValidationExceptionMapper`: `<method>.<param>.<field>: <message>`, sorted. */
export function validationError(prefix: string, violations: Record<string, string | undefined>) {
  const details = Object.entries(violations)
    .filter((entry): entry is [string, string] => entry[1] !== undefined)
    .map(([field, message]) => `${prefix}.${field}: ${message}`)
    .sort()
  return details.length
    ? apiError(400, 'Validation Failed', 'One or more fields are invalid', details)
    : null
}

export function notFound(message: string) {
  return apiError(404, 'Not Found', message)
}

export const NOT_BLANK = 'must not be blank'
export const NOT_NULL = 'must not be null'

export function isBlank(value: unknown): boolean {
  return typeof value !== 'string' || value.trim() === ''
}

/** Reads a JSON body, `{}` when missing or malformed. */
export async function jsonBody<T extends object>(request: Request): Promise<Partial<T>> {
  try {
    const body: unknown = await request.json()
    return body && typeof body === 'object' ? body : {}
  } catch {
    return {}
  }
}

/** A lower-case random UUID v4 (Java `UUID.toString()` format). */
export function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function nowLocal(): string {
  return formatLocalDateTime(new Date())
}

export interface TokenClaims {
  studio_id?: string
  sub?: string
  sid?: string
  groups?: string[]
  exp?: number
  /** Must change password (temporary-password token). */
  mcp?: boolean
  rememberMe?: boolean
}

function jwtPayload(token: string): TokenClaims | null {
  const part = token.split('.')[1]
  if (!part) return null
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as TokenClaims
  } catch {
    return null
  }
}

/** Claims of the bearer token, `null` when missing/malformed/expired. */
export function tokenClaims(request: Request): TokenClaims | null {
  const header = request.headers.get('Authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  const payload = token ? jwtPayload(token) : null
  if (!payload || (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now())) {
    return null
  }
  return payload
}

export const PASSWORD_CHANGE_REQUIRED_RESPONSE = () =>
  apiError(
    403,
    'Forbidden',
    'Devi impostare una nuova password prima di continuare.',
    [],
    'PASSWORD_CHANGE_REQUIRED',
  )

/**
 * 401 (empty body, like Quarkus) unless a non-expired bearer token is present; 403
 * `PASSWORD_CHANGE_REQUIRED` for a temporary-password token (except change-password).
 */
export function requireAuth(
  request: Request,
  { allowPasswordChange = false }: { allowPasswordChange?: boolean } = {},
): Response | null {
  const claims = tokenClaims(request)
  if (!claims) return new HttpResponse(null, { status: 401 })
  if (claims.mcp === true && !allowPasswordChange) return PASSWORD_CHANGE_REQUIRED_RESPONSE()
  return null
}

export function noContent() {
  return new HttpResponse(null, { status: 204 })
}
