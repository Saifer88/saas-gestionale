import { http, HttpResponse } from 'msw'
import type {
  AdminAccount,
  AdminAccountCreate,
  AdminAccountCreated,
  AdminAccountUpdate,
  AdminStudio,
  AdminStudioDraft,
  TemporaryPassword,
} from '@/api/types'
import { formatLocalDateTime } from '@/lib/dates'
import { getDb, mutateDb, transactDb, type MockAccount, type MockDb, type MockStudio } from '../db'
import {
  API,
  apiError,
  isBlank,
  jsonBody,
  latency,
  NOT_BLANK,
  notFound,
  requireAuth,
  tokenClaims,
  uuid,
  validationError,
} from './utils'

/** Mirrors `gestionale.auth.temp-password-hours`. */
const TEMP_PASSWORD_HOURS = 72
/** Same alphabet as the backend `TemporaryPasswordGenerator` (no look-alike glyphs). */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
const PASSWORD_LENGTH = 12
const DEFAULT_TIME_ZONE = 'Europe/Rome'

/** A business-rule failure: rolls back the whole mutation, answered as 409 with a `code`. */
class Conflict extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

export function generateTemporaryPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(PASSWORD_LENGTH))
  return Array.from(bytes, (byte) => ALPHABET.charAt(byte % ALPHABET.length)).join('')
}

function temporaryExpiry(): string {
  return formatLocalDateTime(new Date(Date.now() + TEMP_PASSWORD_HOURS * 3_600_000))
}

const forbidden = () => new HttpResponse(null, { status: 403 })
const badRequest = (message: string) => apiError(400, 'Bad Request', message)
const conflict = (error: Conflict) => apiError(409, 'Conflict', error.message, [], error.code)

/** Admin-only endpoint guard: the actor id, or the response to return (401 / 403). */
function admin(request: Request): { actorId: string } | { response: Response } {
  const denied = requireAuth(request)
  if (denied) return { response: denied }
  const claims = tokenClaims(request)
  if (!claims?.groups?.includes('admin')) return { response: forbidden() }
  return { actorId: claims.sub ?? '' }
}

const isActiveAdmin = (db: MockDb, account: MockAccount) =>
  account.active &&
  account.role === 'admin' &&
  !!db.studios.find((studio) => studio.id === account.studioId)?.active

function accountDto(db: MockDb, account: MockAccount): AdminAccount {
  const { password: _password, ...rest } = account
  const studio = db.studios.find((item) => item.id === account.studioId)
  return { ...rest, studioName: studio?.name ?? '', studioActive: studio?.active ?? false }
}

function studioDto(db: MockDb, studio: MockStudio): AdminStudio {
  const accounts = db.accounts.filter((account) => account.studioId === studio.id)
  return {
    ...studio,
    accountCount: accounts.length,
    activeAccountCount: accounts.filter((account) => account.active).length,
  }
}

const norm = (value: string) => value.trim().toLowerCase()
const byName = (a: string, b: string) => a.localeCompare(b, 'it', { sensitivity: 'base' })
const STATUSES = ['active', 'inactive', 'all'] as const
type Status = (typeof STATUSES)[number]

function parseStatus(raw: string | null, fallback: Status): Status | null {
  if (raw === null || raw === '') return fallback
  return (STATUSES as readonly string[]).includes(raw) ? (raw as Status) : null
}

const statusMatches = (status: Status, active: boolean) =>
  status === 'all' || (status === 'active' ? active : !active)

function validTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('it-IT', { timeZone: value })
    return true
  } catch {
    return false
  }
}

const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const emailProblem = (value: unknown) =>
  isBlank(value)
    ? NOT_BLANK
    : EMAIL_FORMAT.test(String(value).trim())
      ? undefined
      : 'must be a well-formed email address'

function emailTaken(db: MockDb, email: string, exceptId?: string): boolean {
  return db.accounts.some(
    (account) => account.id !== exceptId && norm(account.email) === norm(email),
  )
}

function roleOf(value: unknown): 'admin' | 'user' | null {
  return value === 'admin' || value === 'user' ? value : null
}

/** Runs a mutation like a transactional backend method: `Conflict` → 409 + rollback. */
function run<T>(change: (db: MockDb) => T): { value: T } | { response: Response } {
  try {
    return { value: transactDb(change) }
  } catch (error) {
    if (error instanceof Conflict) return { response: conflict(error) }
    throw error
  }
}

/** Throws unless an active admin would remain once `leaving` no longer counts. */
function lastAdminCheck(db: MockDb, leaving: MockAccount[]) {
  const remaining = db.accounts.filter(
    (account) => isActiveAdmin(db, account) && !leaving.some((gone) => gone.id === account.id),
  )
  if (remaining.length === 0) {
    throw new Conflict('LAST_ADMIN', 'Deve restare almeno un amministratore attivo.')
  }
}

export const adminHandlers = [
  // ---- Accounts ----
  http.get(`${API}/admin/accounts`, async ({ request }) => {
    await latency()
    const guard = admin(request)
    if ('response' in guard) return guard.response
    const url = new URL(request.url)
    const status = parseStatus(url.searchParams.get('status'), 'all')
    if (!status) return badRequest('Invalid status')
    const role = url.searchParams.get('role')
    if (role && !roleOf(role)) return badRequest('Invalid role')
    const q = norm(url.searchParams.get('q') ?? '')
    const studioId = url.searchParams.get('studioId')
    const db = getDb()
    const list = db.accounts
      .map((account) => accountDto(db, account))
      .filter(
        (account) =>
          statusMatches(status, account.active) &&
          (!role || account.role === role) &&
          (!studioId || account.studioId === studioId) &&
          (!q ||
            [account.email, account.displayName, account.studioName].some((field) =>
              norm(field).includes(q),
            )),
      )
      .sort((a, b) => byName(a.displayName, b.displayName))
    return HttpResponse.json(list)
  }),
  http.post(`${API}/admin/accounts`, async ({ request }) => {
    await latency()
    const guard = admin(request)
    if ('response' in guard) return guard.response
    const body = await jsonBody<AdminAccountCreate>(request)
    const invalid = validationError('create.draft', {
      email: emailProblem(body.email),
      displayName: isBlank(body.displayName) ? NOT_BLANK : undefined,
    })
    if (invalid) return invalid
    const role = body.role === undefined ? 'user' : roleOf(body.role)
    if (!role) return badRequest('Invalid role')
    const hasStudioId = !isBlank(body.studioId)
    const hasStudioName = !isBlank(body.studioName)
    if (hasStudioId === hasStudioName) return badRequest('Provide either studioId or studioName')
    const temporaryPassword = generateTemporaryPassword()
    const expires = temporaryExpiry()
    const outcome = run((db): AdminAccountCreated | 'not-found' => {
      if (emailTaken(db, String(body.email))) {
        throw new Conflict('EMAIL_TAKEN', 'Esiste già un account con questa email.')
      }
      let studio: MockStudio | undefined
      if (hasStudioId) {
        studio = db.studios.find((item) => item.id === body.studioId)
        if (!studio) return 'not-found'
        if (!studio.active) throw new Conflict('STUDIO_INACTIVE', 'Lo studio è disattivato.')
      } else {
        studio = {
          id: uuid(),
          name: String(body.studioName).trim(),
          timeZone: DEFAULT_TIME_ZONE,
          active: true,
          createdAt: formatLocalDateTime(new Date()),
        }
        db.studios.push(studio)
      }
      const account: MockAccount = {
        id: uuid(),
        studioId: studio.id,
        email: String(body.email).trim(),
        displayName: String(body.displayName).trim(),
        role,
        active: true,
        mustChangePassword: true,
        temporaryPasswordExpiresAt: expires,
        createdAt: formatLocalDateTime(new Date()),
        password: temporaryPassword,
      }
      db.accounts.push(account)
      return {
        account: accountDto(db, account),
        temporaryPassword,
        temporaryPasswordExpiresAt: expires,
      }
    })
    if ('response' in outcome) return outcome.response
    if (outcome.value === 'not-found') return notFound('Studio non trovato.')
    return HttpResponse.json(outcome.value, { status: 201 })
  }),
  http.get(`${API}/admin/accounts/:id`, async ({ request, params }) => {
    await latency()
    const guard = admin(request)
    if ('response' in guard) return guard.response
    const db = getDb()
    const account = db.accounts.find((item) => item.id === params.id)
    return account ? HttpResponse.json(accountDto(db, account)) : notFound('Account non trovato.')
  }),
  http.put(`${API}/admin/accounts/:id`, async ({ request, params }) => {
    await latency()
    const guard = admin(request)
    if ('response' in guard) return guard.response
    const body = await jsonBody<AdminAccountUpdate>(request)
    const invalid = validationError('update.draft', {
      displayName: isBlank(body.displayName) ? NOT_BLANK : undefined,
      email: emailProblem(body.email),
      role: isBlank(body.role) ? NOT_BLANK : undefined,
      studioId: isBlank(body.studioId) ? 'must not be null' : undefined,
    })
    if (invalid) return invalid
    const role = roleOf(body.role)
    if (!role) return badRequest('Invalid role')
    const outcome = run((db): AdminAccount | 'not-found' => {
      const account = db.accounts.find((item) => item.id === params.id)
      if (!account) return 'not-found'
      if (emailTaken(db, String(body.email), account.id)) {
        throw new Conflict('EMAIL_TAKEN', 'Esiste già un account con questa email.')
      }
      if (body.studioId !== account.studioId) {
        const studio = db.studios.find((item) => item.id === body.studioId)
        if (!studio) return 'not-found'
        if (!studio.active) throw new Conflict('STUDIO_INACTIVE', 'Lo studio è disattivato.')
      }
      const demoting = account.role === 'admin' && role !== 'admin'
      if (demoting && account.id === guard.actorId) {
        throw new Conflict(
          'SELF_DEMOTION',
          'Non puoi togliere a te stesso il ruolo di amministratore.',
        )
      }
      account.displayName = String(body.displayName).trim()
      account.email = String(body.email).trim()
      account.role = role
      account.studioId = String(body.studioId)
      lastAdminCheck(db, [])
      return accountDto(db, account)
    })
    if ('response' in outcome) return outcome.response
    if (outcome.value === 'not-found') return notFound('Account non trovato.')
    return HttpResponse.json(outcome.value)
  }),
  http.post(`${API}/admin/accounts/:id/deactivate`, async ({ request, params }) => {
    await latency()
    const guard = admin(request)
    if ('response' in guard) return guard.response
    const outcome = run((db): AdminAccount | 'not-found' => {
      const account = db.accounts.find((item) => item.id === params.id)
      if (!account) return 'not-found'
      if (!account.active) return accountDto(db, account)
      if (account.id === guard.actorId) {
        throw new Conflict('SELF_DEACTIVATION', 'Non puoi disattivare il tuo account.')
      }
      if (isActiveAdmin(db, account)) lastAdminCheck(db, [account])
      account.active = false
      return accountDto(db, account)
    })
    if ('response' in outcome) return outcome.response
    if (outcome.value === 'not-found') return notFound('Account non trovato.')
    return HttpResponse.json(outcome.value)
  }),
  http.post(`${API}/admin/accounts/:id/reactivate`, async ({ request, params }) => {
    await latency()
    const guard = admin(request)
    if ('response' in guard) return guard.response
    const outcome = run((db): AdminAccount | 'not-found' => {
      const account = db.accounts.find((item) => item.id === params.id)
      if (!account) return 'not-found'
      if (account.active) return accountDto(db, account)
      if (!db.studios.find((studio) => studio.id === account.studioId)?.active) {
        throw new Conflict('STUDIO_INACTIVE', 'Lo studio è disattivato.')
      }
      account.active = true
      return accountDto(db, account)
    })
    if ('response' in outcome) return outcome.response
    if (outcome.value === 'not-found') return notFound('Account non trovato.')
    return HttpResponse.json(outcome.value)
  }),
  http.post(`${API}/admin/accounts/:id/reset-password`, async ({ request, params }) => {
    await latency()
    const guard = admin(request)
    if ('response' in guard) return guard.response
    const temporaryPassword = generateTemporaryPassword()
    const expires = temporaryExpiry()
    const outcome = run((db): TemporaryPassword | 'not-found' => {
      const account = db.accounts.find((item) => item.id === params.id)
      if (!account) return 'not-found'
      if (account.id === guard.actorId) {
        throw new Conflict('SELF_RESET', 'Non puoi reimpostare la tua password da qui.')
      }
      if (!account.active) {
        throw new Conflict('ACCOUNT_INACTIVE', "L'account è disattivato.")
      }
      account.password = temporaryPassword
      account.mustChangePassword = true
      account.temporaryPasswordExpiresAt = expires
      return { temporaryPassword, temporaryPasswordExpiresAt: expires }
    })
    if ('response' in outcome) return outcome.response
    if (outcome.value === 'not-found') return notFound('Account non trovato.')
    return HttpResponse.json(outcome.value)
  }),
  // ---- Studios ----
  http.get(`${API}/admin/studios`, async ({ request }) => {
    await latency()
    const guard = admin(request)
    if ('response' in guard) return guard.response
    const url = new URL(request.url)
    const status = parseStatus(url.searchParams.get('status'), 'active')
    if (!status) return badRequest('Invalid status')
    const q = norm(url.searchParams.get('q') ?? '')
    const db = getDb()
    const list = db.studios
      .filter((studio) => statusMatches(status, studio.active) && norm(studio.name).includes(q))
      .map((studio) => studioDto(db, studio))
      .sort((a, b) => byName(a.name, b.name))
    return HttpResponse.json(list)
  }),
  http.post(`${API}/admin/studios`, async ({ request }) => {
    await latency()
    const guard = admin(request)
    if ('response' in guard) return guard.response
    const body = await jsonBody<AdminStudioDraft>(request)
    const invalid = validationError('create.draft', {
      name: isBlank(body.name) ? NOT_BLANK : undefined,
    })
    if (invalid) return invalid
    const timeZone = isBlank(body.timeZone) ? DEFAULT_TIME_ZONE : String(body.timeZone).trim()
    if (!validTimeZone(timeZone)) return badRequest('Invalid time zone')
    const studio = mutateDb((db) => {
      const created: MockStudio = {
        id: uuid(),
        name: String(body.name).trim(),
        timeZone,
        active: true,
        createdAt: formatLocalDateTime(new Date()),
      }
      db.studios.push(created)
      return studioDto(db, created)
    })
    return HttpResponse.json(studio, { status: 201 })
  }),
  http.get(`${API}/admin/studios/:id`, async ({ request, params }) => {
    await latency()
    const guard = admin(request)
    if ('response' in guard) return guard.response
    const db = getDb()
    const studio = db.studios.find((item) => item.id === params.id)
    return studio ? HttpResponse.json(studioDto(db, studio)) : notFound('Studio non trovato.')
  }),
  http.put(`${API}/admin/studios/:id`, async ({ request, params }) => {
    await latency()
    const guard = admin(request)
    if ('response' in guard) return guard.response
    const body = await jsonBody<AdminStudioDraft>(request)
    const invalid = validationError('update.draft', {
      name: isBlank(body.name) ? NOT_BLANK : undefined,
    })
    if (invalid) return invalid
    const timeZone = isBlank(body.timeZone) ? DEFAULT_TIME_ZONE : String(body.timeZone).trim()
    if (!validTimeZone(timeZone)) return badRequest('Invalid time zone')
    const updated = mutateDb((db) => {
      const studio = db.studios.find((item) => item.id === params.id)
      if (!studio) return null
      studio.name = String(body.name).trim()
      studio.timeZone = timeZone
      return studioDto(db, studio)
    })
    return updated ? HttpResponse.json(updated) : notFound('Studio non trovato.')
  }),
  http.post(`${API}/admin/studios/:id/deactivate`, async ({ request, params }) => {
    await latency()
    const guard = admin(request)
    if ('response' in guard) return guard.response
    const outcome = run((db): AdminStudio | 'not-found' => {
      const studio = db.studios.find((item) => item.id === params.id)
      if (!studio) return 'not-found'
      if (!studio.active) return studioDto(db, studio)
      const members = db.accounts.filter((account) => account.studioId === studio.id)
      if (members.some((account) => account.id === guard.actorId)) {
        throw new Conflict('SELF_DEACTIVATION', 'Non puoi disattivare lo studio del tuo account.')
      }
      const admins = members.filter((account) => isActiveAdmin(db, account))
      if (admins.length > 0) lastAdminCheck(db, admins)
      studio.active = false
      return studioDto(db, studio)
    })
    if ('response' in outcome) return outcome.response
    if (outcome.value === 'not-found') return notFound('Studio non trovato.')
    return HttpResponse.json(outcome.value)
  }),
  http.post(`${API}/admin/studios/:id/reactivate`, async ({ request, params }) => {
    await latency()
    const guard = admin(request)
    if ('response' in guard) return guard.response
    const updated = mutateDb((db) => {
      const studio = db.studios.find((item) => item.id === params.id)
      if (!studio) return null
      studio.active = true
      return studioDto(db, studio)
    })
    return updated ? HttpResponse.json(updated) : notFound('Studio non trovato.')
  }),
]
