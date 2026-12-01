import { http, HttpResponse } from 'msw'
import type {
  ServiceRate,
  ServiceRateDraft,
  TrainingService,
  TrainingServiceDraft,
} from '@/api/types'
import { getDb, mutateDb } from '../db'
import {
  API,
  isBlank,
  jsonBody,
  latency,
  noContent,
  NOT_BLANK,
  notFound,
  requireAuth,
  uuid,
  validationError,
} from './utils'

const POSITIVE = 'must be greater than 0'
const POSITIVE_OR_ZERO = 'must be greater than or equal to 0'

/**
 * Rates in list order: `sortOrder` first (GAP, Swift `ServiceTariffs.options`), then price
 * (the real backend orders by `priceCents` only).
 */
function ordered(rates: ServiceRate[]): ServiceRate[] {
  return [...rates].sort(
    (a, b) =>
      (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER) ||
      a.priceCents - b.priceCents,
  )
}

function view(service: TrainingService, includeArchivedRates: boolean): TrainingService {
  const rates = includeArchivedRates ? service.rates : service.rates.filter((r) => !r.archived)
  return { ...service, rates: ordered(rates) }
}

function findService(id: unknown): TrainingService | undefined {
  return getDb().services.find((s) => s.id === id)
}

function serviceNotFound(id: unknown) {
  return notFound(`TrainingService not found: ${String(id)}`)
}

function rateNotFound(id: unknown) {
  return notFound(`ServiceRate not found: ${String(id)}`)
}

/** `@Positive Integer durationMinutes`: null/absent is allowed (ignored by the mapper). */
function invalidDuration(value: unknown): boolean {
  return value !== undefined && value !== null && !(typeof value === 'number' && value > 0)
}

function validateService(prefix: string, draft: Partial<TrainingServiceDraft>) {
  return validationError(prefix, {
    name: isBlank(draft.name) ? NOT_BLANK : undefined,
    durationMinutes: invalidDuration(draft.durationMinutes) ? POSITIVE : undefined,
  })
}

function validateRate(prefix: string, draft: Partial<ServiceRateDraft>) {
  return validationError(prefix, {
    name: isBlank(draft.name) ? NOT_BLANK : undefined,
    priceCents:
      typeof draft.priceCents === 'number' && draft.priceCents < 0 ? POSITIVE_OR_ZERO : undefined,
    durationMinutes: invalidDuration(draft.durationMinutes) ? POSITIVE : undefined,
  })
}

/** Mirrors `ServiceCatalogMapper.applyServiceDraft`: null/absent fields are left unchanged. */
function applyServiceDraft(service: TrainingService, draft: Partial<TrainingServiceDraft>) {
  service.name = String(draft.name)
  if (typeof draft.description === 'string') service.description = draft.description
  if (typeof draft.durationMinutes === 'number') service.durationMinutes = draft.durationMinutes
  if (typeof draft.colorHex === 'string') service.colorHex = draft.colorHex
}

/** Mirrors `applyRateDraft`, plus the `sortOrder` GAP. */
function applyRateDraft(rate: ServiceRate, draft: Partial<ServiceRateDraft>) {
  rate.name = String(draft.name)
  rate.priceCents = typeof draft.priceCents === 'number' ? draft.priceCents : 0
  if (typeof draft.durationMinutes === 'number') rate.durationMinutes = draft.durationMinutes
  if (typeof draft.sortOrder === 'number') rate.sortOrder = draft.sortOrder
}

/** The rate `rateId` of service `id`, or the 404 the backend would answer. */
function findRate(
  id: unknown,
  rateId: unknown,
): { service: TrainingService; rate: ServiceRate } | Response {
  const service = findService(id)
  if (!service) return serviceNotFound(id)
  const rate = service.rates.find((r) => r.id === rateId)
  return rate ? { service, rate } : rateNotFound(rateId)
}

export const serviceHandlers = [
  http.get(`${API}/services`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const includeArchived = new URL(request.url).searchParams.get('includeArchived') === 'true'
    const list = getDb()
      .services.filter((service) => includeArchived || !service.archived)
      .map((service) => view(service, includeArchived))
      .sort((a, b) => a.name.localeCompare(b.name, 'it'))
    return HttpResponse.json(list)
  }),

  http.get(`${API}/services/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const service = findService(params.id)
    return service ? HttpResponse.json(view(service, true)) : serviceNotFound(params.id)
  }),

  http.post(`${API}/services`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<TrainingServiceDraft>(request)
    const invalid = validateService('create.draft', draft)
    if (invalid) return invalid
    const service: TrainingService = {
      id: uuid(),
      name: '',
      description: '',
      durationMinutes: 60,
      colorHex: '',
      archived: false,
      rates: [],
    }
    applyServiceDraft(service, draft)
    mutateDb((db) => db.services.push(service))
    return HttpResponse.json(view(service, true), { status: 201 })
  }),

  http.put(`${API}/services/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<TrainingServiceDraft>(request)
    const invalid = validateService('update.draft', draft)
    if (invalid) return invalid
    const service = findService(params.id)
    if (!service) return serviceNotFound(params.id)
    mutateDb(() => {
      applyServiceDraft(service, draft)
    })
    return HttpResponse.json(view(service, true))
  }),

  http.delete(`${API}/services/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const service = findService(params.id)
    if (!service) return serviceNotFound(params.id)
    mutateDb(() => {
      service.archived = true
    })
    return noContent()
  }),

  http.post(`${API}/services/:id/restore`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const service = findService(params.id)
    if (!service) return serviceNotFound(params.id)
    mutateDb(() => {
      service.archived = false
    })
    return noContent()
  }),

  http.post(`${API}/services/:id/rates`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<ServiceRateDraft>(request)
    const invalid = validateRate('addRate.draft', draft)
    if (invalid) return invalid
    const service = findService(params.id)
    if (!service) return serviceNotFound(params.id)
    const rate: ServiceRate = {
      id: uuid(),
      serviceId: service.id,
      name: '',
      priceCents: 0,
      durationMinutes: 60,
      archived: false,
      sortOrder: service.rates.length,
    }
    applyRateDraft(rate, draft)
    mutateDb(() => service.rates.push(rate))
    return HttpResponse.json(rate, { status: 201 })
  }),

  http.put(`${API}/services/:id/rates/:rateId`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<ServiceRateDraft>(request)
    const invalid = validateRate('updateRate.draft', draft)
    if (invalid) return invalid
    const found = findRate(params.id, params.rateId)
    if (found instanceof Response) return found
    mutateDb(() => {
      applyRateDraft(found.rate, draft)
    })
    return HttpResponse.json(found.rate)
  }),

  http.delete(`${API}/services/:id/rates/:rateId`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const found = findRate(params.id, params.rateId)
    if (found instanceof Response) return found
    mutateDb(() => {
      found.rate.archived = true
    })
    return noContent()
  }),

  http.post(`${API}/services/:id/rates/:rateId/restore`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const found = findRate(params.id, params.rateId)
    if (found instanceof Response) return found
    mutateDb(() => {
      found.rate.archived = false
    })
    return noContent()
  }),
]
