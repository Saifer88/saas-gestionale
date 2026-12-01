import { http, HttpResponse } from 'msw'
import type { ChangePasswordRequest, LoginRequest, TokenResponse } from '@/api/types'
import { getDb, mutateDb, type MockAccount } from '../db'
import { MOCK_ACCOUNT_ID, MOCK_STUDIO_ID } from '../seed'
import {
  API,
  apiError,
  isBlank,
  jsonBody,
  latency,
  NOT_BLANK,
  requireAuth,
  tokenClaims,
  validationError,
} from './utils'

export { MOCK_ACCOUNT_ID, MOCK_STUDIO_ID }

const TOKEN_SECONDS = 8 * 60 * 60

function base64Url(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export interface FakeJwtClaims {
  sub?: string
  studioId?: string
  role?: 'admin' | 'user'
  name?: string
  /** Must change password (temporary-password token). */
  mcp?: boolean
}

/** Unsigned fake JWT `header.payload.sig` with `{sub, studio_id, groups, mcp, exp}`. */
export function fakeJwt(
  email: string,
  expiresInSeconds = TOKEN_SECONDS,
  claims: FakeJwtClaims = {},
): string {
  const header = base64Url(JSON.stringify({ alg: 'none', typ: 'JWT' }))
  const payload = base64Url(
    JSON.stringify({
      sub: claims.sub ?? MOCK_ACCOUNT_ID,
      upn: email,
      studio_id: claims.studioId ?? MOCK_STUDIO_ID,
      groups: [claims.role ?? 'admin'],
      name: claims.name ?? 'Paola',
      mcp: claims.mcp ?? false,
      exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
    }),
  )
  return `${header}.${payload}.mock-signature`
}

function tokenResponseFor(account: MockAccount): TokenResponse {
  return {
    accessToken: fakeJwt(account.email, TOKEN_SECONDS, {
      sub: account.id,
      studioId: account.studioId,
      role: account.role,
      name: account.displayName,
      mcp: account.mustChangePassword,
    }),
    expiresInSeconds: TOKEN_SECONDS,
    studioId: account.studioId,
    role: account.role,
    displayName: account.displayName,
    mustChangePassword: account.mustChangePassword,
  }
}

const unauthorized = () => new HttpResponse(null, { status: 401 })

export const authHandlers = [
  http.post(`${API}/auth/login`, async ({ request }) => {
    await latency()
    const body = await jsonBody<LoginRequest>(request)
    const invalid = validationError('login.request', {
      email: isBlank(body.email) ? NOT_BLANK : undefined,
      password: isBlank(body.password) ? NOT_BLANK : undefined,
    })
    if (invalid) return invalid
    const email = String(body.email).trim().toLowerCase()
    const db = getDb()
    // The demo admin answers to any unknown email (existing demo behaviour).
    const account =
      db.accounts.find((item) => item.email.toLowerCase() === email) ??
      db.accounts.find((item) => item.id === MOCK_ACCOUNT_ID)
    if (!account) return unauthorized()
    const studio = db.studios.find((item) => item.id === account.studioId)
    if (!account.active || !studio?.active) return unauthorized()
    if (account.password !== null && body.password !== account.password) return unauthorized()
    if (
      account.mustChangePassword &&
      account.temporaryPasswordExpiresAt &&
      new Date(account.temporaryPasswordExpiresAt).getTime() <= Date.now()
    ) {
      return apiError(
        401,
        'Unauthorized',
        'La password temporanea è scaduta.',
        [],
        'TEMP_PASSWORD_EXPIRED',
      )
    }
    return HttpResponse.json(tokenResponseFor(account))
  }),
  http.post(`${API}/auth/change-password`, async ({ request }) => {
    await latency()
    const denied = requireAuth(request, { allowPasswordChange: true })
    if (denied) return denied
    const body = await jsonBody<ChangePasswordRequest>(request)
    const invalid = validationError('changePassword.request', {
      currentPassword: isBlank(body.currentPassword) ? NOT_BLANK : undefined,
      newPassword: isBlank(body.newPassword)
        ? NOT_BLANK
        : String(body.newPassword).length < 8
          ? 'La nuova password deve avere almeno 8 caratteri'
          : undefined,
    })
    if (invalid) return invalid
    const subject = tokenClaims(request)?.sub
    const account = getDb().accounts.find((item) => item.id === subject)
    if (!account?.active) return unauthorized()
    if (account.password !== null && body.currentPassword !== account.password) {
      return apiError(400, 'Bad Request', 'La password attuale non è corretta.')
    }
    if (body.currentPassword === body.newPassword) {
      return apiError(
        400,
        'Bad Request',
        'La nuova password deve essere diversa da quella attuale.',
      )
    }
    const updated = mutateDb((db) => {
      const stored = db.accounts.find((item) => item.id === account.id)
      if (!stored) return account
      stored.password = String(body.newPassword)
      stored.mustChangePassword = false
      stored.temporaryPasswordExpiresAt = null
      return stored
    })
    return HttpResponse.json(tokenResponseFor(updated))
  }),
]
