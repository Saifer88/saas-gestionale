import { http, HttpResponse } from 'msw'
import type { ClientDraft, ClientStatusFilter } from '@/api/types'
import { key, phone } from '@/lib/text'
import { getDb, mutateDb, type MockClient } from '../db'
import { clientDetail, clientSummary } from '../derive'
import {
  API,
  isBlank,
  jsonBody,
  latency,
  noContent,
  NOT_BLANK,
  notFound,
  nowLocal,
  requireAuth,
  uuid,
  validationError,
} from './utils'

const NOT_FOUND = 'Cliente non trovato'

/** Balance and history are derived like `AccountService` (see `derive.ts`). */
const toSummary = (client: MockClient) => clientSummary(getDb(), client)
const toDetail = (client: MockClient) => clientDetail(getDb(), client)

function byName(a: MockClient, b: MockClient): number {
  return (
    key(a.lastName).localeCompare(key(b.lastName), 'it') ||
    key(a.firstName).localeCompare(key(b.firstName), 'it')
  )
}

function matchesQuery(client: MockClient, q: string): boolean {
  const haystack = key(`${client.firstName} ${client.lastName} ${client.email}`)
  const digits = phone(client.phone)
  return key(q)
    .split(' ')
    .filter(Boolean)
    .every(
      (token) => haystack.includes(token) || (/\d/.test(token) && digits.includes(phone(token))),
    )
}

function validate(prefix: string, draft: Partial<ClientDraft>) {
  return validationError(prefix, {
    firstName: isBlank(draft.firstName) ? NOT_BLANK : undefined,
    lastName: isBlank(draft.lastName) ? NOT_BLANK : undefined,
  })
}

type StringField =
  'phone' | 'email' | 'taxCode' | 'billingAddress' | 'notes' | 'anamnesis' | 'physicalAnalysis'
const STRING_FIELDS: StringField[] = [
  'phone',
  'email',
  'taxCode',
  'billingAddress',
  'notes',
  'anamnesis',
  'physicalAnalysis',
]

/**
 * Applies a draft like the finished backend would. Mirrors `ClientMapper.applyDraft` for
 * strings (null/absent = unchanged), but also honours preferences, `joinedOn` and clearing
 * `birthDate` with null (all GAPs on the real backend).
 */
function applyDraft(client: MockClient, draft: Partial<ClientDraft>) {
  client.firstName = String(draft.firstName).trim()
  client.lastName = String(draft.lastName).trim()
  for (const field of STRING_FIELDS) {
    const value = draft[field]
    if (typeof value === 'string') client[field] = value
  }
  if ('birthDate' in draft) client.birthDate = draft.birthDate ?? null
  if ('preferredServiceId' in draft) client.preferredServiceId = draft.preferredServiceId ?? null
  if ('preferredRateId' in draft) client.preferredRateId = draft.preferredRateId ?? null
  if (!client.preferredServiceId) client.preferredRateId = null
  if (draft.joinedOn) client.joinedOn = draft.joinedOn
  client.updatedAt = nowLocal()
}

function find(id: unknown): MockClient | undefined {
  return getDb().clients.find((client) => client.id === id)
}

export const clientHandlers = [
  http.get(`${API}/clients`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const params = new URL(request.url).searchParams
    const status = (params.get('status') ?? 'active') as ClientStatusFilter
    const q = params.get('q')?.trim() ?? ''
    const list = getDb()
      .clients.filter((client) =>
        status === 'all' ? true : status === 'archived' ? client.archived : !client.archived,
      )
      .filter((client) => (q ? matchesQuery(client, q) : true))
      .sort(byName)
      .map(toSummary)
    return HttpResponse.json(list)
  }),

  http.get(`${API}/clients/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const client = find(params.id)
    return client ? HttpResponse.json(toDetail(client)) : notFound(NOT_FOUND)
  }),

  http.post(`${API}/clients`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<ClientDraft>(request)
    const invalid = validate('create.draft', draft)
    if (invalid) return invalid
    const now = nowLocal()
    const client: MockClient = {
      id: uuid(),
      firstName: '',
      lastName: '',
      phone: '',
      email: '',
      taxCode: '',
      billingAddress: '',
      birthDate: null,
      notes: '',
      anamnesis: '',
      physicalAnalysis: '',
      preferredServiceId: null,
      preferredRateId: null,
      preferredPackageId: null,
      preferredTime: null,
      preferredDurationMinutes: null,
      preferredPriceCents: null,
      joinedOn: draft.joinedOn ?? now,
      archived: false,
      legacyHistory: [],
      createdAt: now,
      updatedAt: now,
    }
    applyDraft(client, draft)
    mutateDb((db) => db.clients.push(client))
    return HttpResponse.json(toDetail(client), { status: 201 })
  }),

  http.put(`${API}/clients/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<ClientDraft>(request)
    const invalid = validate('update.draft', draft)
    if (invalid) return invalid
    const client = find(params.id)
    if (!client) return notFound(NOT_FOUND)
    mutateDb(() => applyDraft(client, draft))
    return HttpResponse.json(toDetail(client))
  }),

  http.delete(`${API}/clients/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const client = find(params.id)
    if (!client) return notFound(NOT_FOUND)
    mutateDb(() => {
      client.archived = true
      client.updatedAt = nowLocal()
    })
    return noContent()
  }),

  http.post(`${API}/clients/:id/restore`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const client = find(params.id)
    if (!client) return notFound(NOT_FOUND)
    mutateDb(() => {
      client.archived = false
      client.updatedAt = nowLocal()
    })
    return noContent()
  }),
]
