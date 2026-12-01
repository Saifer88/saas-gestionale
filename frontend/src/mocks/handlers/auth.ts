import { http, HttpResponse } from 'msw'
import type { ChangePasswordRequest, LoginRequest, TokenResponse } from '@/api/types'
import { getDb, mutateDb } from '../db'
import {
  API,
  apiError,
  isBlank,
  jsonBody,
  latency,
  NOT_BLANK,
  requireAuth,
  validationError,
} from './utils'

export const MOCK_STUDIO_ID = '57d10000-0000-4000-8000-000000000001'
export const MOCK_ACCOUNT_ID = 'acc00000-0000-4000-8000-000000000001'
const TOKEN_SECONDS = 8 * 60 * 60

function base64Url(value: string): string {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Unsigned fake JWT `header.payload.sig` with `{sub, studio_id, groups, exp}`. */
export function fakeJwt(email: string, expiresInSeconds = TOKEN_SECONDS): string {
  const header = base64Url(JSON.stringify({ alg: 'none', typ: 'JWT' }))
  const payload = base64Url(
    JSON.stringify({
      sub: MOCK_ACCOUNT_ID,
      upn: email,
      studio_id: MOCK_STUDIO_ID,
      groups: ['admin'],
      name: 'Paola',
      exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
    }),
  )
  return `${header}.${payload}.mock-signature`
}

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
    const stored = getDb().password
    if (stored !== null && body.password !== stored) {
      return new HttpResponse(null, { status: 401 })
    }
    const response: TokenResponse = {
      accessToken: fakeJwt(email),
      expiresInSeconds: TOKEN_SECONDS,
      studioId: MOCK_STUDIO_ID,
      role: 'admin',
      displayName: 'Paola',
    }
    return HttpResponse.json(response)
  }),

  http.post(`${API}/auth/change-password`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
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
    const stored = getDb().password
    if (stored !== null && body.currentPassword !== stored) {
      return apiError(400, 'Bad Request', 'La password attuale non è corretta.')
    }
    mutateDb((db) => {
      db.password = String(body.newPassword)
    })
    return new HttpResponse(null, { status: 204 })
  }),
]
