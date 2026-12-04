import { http, HttpResponse } from 'msw'
import type {
  ServiceRate,
  ServiceRateDraft,
  ServiceRateItem,
  TrainingService,
  TrainingServiceDraft,
} from '@/api/types'
import { key } from '@/lib/text'
import { getDb, mutateDb, transactDb, type MockDb } from '../db'
import { badRequest, conflict, ruleResponse } from '../derive'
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
const MAX_DURATION = 'must be less than or equal to 1440'
const DISTINCT_NAMES = 'Inserire nomi di tariffa non vuoti e distinti.'
const AT_LEAST_ONE_RATE = 'Inserisci almeno una tariffa.'

/** Rates in list order: `sortOrder`, then price (`ServiceRateRepository.listByServices`). */
function ordered(rates: ServiceRate[]): ServiceRate[] {
  return [...rates].sort((a, b) => a.sortOrder - b.sortOrder || a.priceCents - b.priceCents)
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

/** `@Positive @Max(1440) Integer durationMinutes`: null/absent is allowed (ignored by the mapper). */
function durationViolation(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  if (!(typeof value === 'number' && value > 0)) return POSITIVE
  return value > 1440 ? MAX_DURATION : undefined
}

function validateService(prefix: string, draft: Partial<TrainingServiceDraft>) {
  const violations: Record<string, string | undefined> = {
    name: isBlank(draft.name) ? NOT_BLANK : undefined,
    durationMinutes: durationViolation(draft.durationMinutes),
  }
  // `@Valid` on the list: every item is validated (`rates[i].field`).
  draft.rates?.forEach((rate, index) => {
    violations[`rates[${String(index)}].name`] = isBlank(rate.name) ? NOT_BLANK : undefined
    violations[`rates[${String(index)}].priceCents`] =
      typeof rate.priceCents === 'number' && rate.priceCents < 0 ? POSITIVE_OR_ZERO : undefined
    violations[`rates[${String(index)}].durationMinutes`] = durationViolation(rate.durationMinutes)
  })
  return validationError(prefix, violations)
}

function validateRate(prefix: string, draft: Partial<ServiceRateDraft>) {
  return validationError(prefix, {
    name: isBlank(draft.name) ? NOT_BLANK : undefined,
    priceCents:
      typeof draft.priceCents === 'number' && draft.priceCents < 0 ? POSITIVE_OR_ZERO : undefined,
    durationMinutes: durationViolation(draft.durationMinutes),
  })
}

/** Mirrors `ServiceCatalogMapper.applyServiceDraft`: null/absent fields are left unchanged. */
function applyServiceDraft(service: TrainingService, draft: Partial<TrainingServiceDraft>) {
  service.name = String(draft.name)
  if (typeof draft.description === 'string') service.description = draft.description
  if (typeof draft.durationMinutes === 'number') service.durationMinutes = draft.durationMinutes
  if (typeof draft.colorHex === 'string') service.colorHex = draft.colorHex
}

/** Mirrors `applyRateDraft`. */
function applyRateDraft(rate: ServiceRate, draft: Partial<ServiceRateDraft>) {
  rate.name = String(draft.name)
  rate.priceCents = typeof draft.priceCents === 'number' ? draft.priceCents : 0
  if (typeof draft.durationMinutes === 'number') rate.durationMinutes = draft.durationMinutes
  if (typeof draft.sortOrder === 'number') rate.sortOrder = draft.sortOrder
}

/** Active rates of a service must have distinct names (case/accent-insensitive). */
function checkDistinctName(service: TrainingService, excludeRateId: string | null, name: unknown) {
  const wanted = key(typeof name === 'string' ? name : '')
  const clash = service.rates.some(
    (rate) => !rate.archived && rate.id !== excludeRateId && key(rate.name) === wanted,
  )
  if (clash) throw badRequest(DISTINCT_NAMES)
}

/** `ServiceCatalogService.checkRateItems`: at least one rate, distinct names, ids not repeated. */
function checkRateItems(items: ServiceRateItem[]) {
  if (items.length === 0) throw badRequest(AT_LEAST_ONE_RATE)
  const names = new Set<string>()
  const ids = new Set<string>()
  for (const item of items) {
    const name = key(item.name)
    if (!name || names.has(name)) throw badRequest(DISTINCT_NAMES)
    names.add(name)
    if (item.id) {
      if (ids.has(item.id)) throw badRequest(DISTINCT_NAMES)
      ids.add(item.id)
    }
  }
}

/** Upserts the listed rates (restoring archived ones) and archives the active ones not listed. */
function saveRates(service: TrainingService, items: ServiceRateItem[]) {
  const listed = new Set<string>()
  items.forEach((item, index) => {
    let rate = item.id ? service.rates.find((r) => r.id === item.id) : undefined
    if (!rate) {
      rate = {
        id: uuid(),
        serviceId: service.id,
        name: '',
        priceCents: 0,
        durationMinutes: 60,
        sortOrder: 0,
        archived: false,
      }
      service.rates.push(rate)
    }
    listed.add(rate.id)
    rate.name = item.name.trim()
    rate.priceCents = typeof item.priceCents === 'number' ? item.priceCents : 0
    if (typeof item.durationMinutes === 'number') rate.durationMinutes = item.durationMinutes
    rate.sortOrder = typeof item.sortOrder === 'number' ? item.sortOrder : index
    rate.archived = false
  })
  for (const rate of service.rates) {
    if (!listed.has(rate.id)) rate.archived = true
  }
}

function transact<T>(change: (db: MockDb) => T): T | Response {
  try {
    return transactDb(change)
  } catch (error) {
    return ruleResponse(error)
  }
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
    const result = transact((db) => {
      if (draft.rates) checkRateItems(draft.rates)
      const service: TrainingService = {
        importedPackagesOnly: false,
        id: uuid(),
        name: '',
        description: '',
        durationMinutes: 60,
        colorHex: '',
        archived: false,
        rates: [],
      }
      applyServiceDraft(service, draft)
      db.services.push(service)
      if (draft.rates) saveRates(service, draft.rates)
      return view(service, true)
    })
    return result instanceof Response ? result : HttpResponse.json(result, { status: 201 })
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
    const result = transact(() => {
      if (draft.rates) {
        checkRateItems(draft.rates)
        const own = new Set(service.rates.map((rate) => rate.id))
        const foreign = draft.rates.find((item) => item.id && !own.has(item.id))
        if (foreign) return rateNotFound(foreign.id)
        applyServiceDraft(service, draft)
        saveRates(service, draft.rates)
      } else {
        applyServiceDraft(service, draft)
      }
      return view(service, true)
    })
    return result instanceof Response ? result : HttpResponse.json(result)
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
    const result = transact(() => {
      checkDistinctName(service, null, draft.name)
      const rate: ServiceRate = {
        id: uuid(),
        serviceId: service.id,
        name: '',
        priceCents: 0,
        durationMinutes: 60,
        archived: false,
        sortOrder: 0,
      }
      applyRateDraft(rate, draft)
      service.rates.push(rate)
      return rate
    })
    return result instanceof Response ? result : HttpResponse.json(result, { status: 201 })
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
    const result = transact(() => {
      if (!found.rate.archived) checkDistinctName(found.service, found.rate.id, draft.name)
      applyRateDraft(found.rate, draft)
      return found.rate
    })
    return result instanceof Response ? result : HttpResponse.json(result)
  }),
  http.delete(`${API}/services/:id/rates/:rateId`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const found = findRate(params.id, params.rateId)
    if (found instanceof Response) return found
    const result = transact(() => {
      const active = found.service.rates.filter((rate) => !rate.archived)
      if (!found.rate.archived && active.length <= 1) throw conflict(AT_LEAST_ONE_RATE)
      found.rate.archived = true
    })
    return result instanceof Response ? result : noContent()
  }),
  http.post(`${API}/services/:id/rates/:rateId/restore`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const found = findRate(params.id, params.rateId)
    if (found instanceof Response) return found
    const result = transact(() => {
      if (found.rate.archived) checkDistinctName(found.service, found.rate.id, found.rate.name)
      found.rate.archived = false
    })
    return result instanceof Response ? result : noContent()
  }),
]
