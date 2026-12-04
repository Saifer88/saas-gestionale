/**
 * `LessonPackageResource` (list, detail, purchase, edit, delete: Swift `PackageEditor`). Counters are derived on every read (`derive.ts`).
 */
import { http, HttpResponse } from 'msw'
import type { PackagePurchaseDraft, PackageUpdateDraft } from '@/api/types'
import { isPaymentMethod } from '@/features/agenda/domain/payment'
import { getDb, transactDb, type MockDb, type MockPackage } from '../db'
import {
  badRequest,
  byPurchaseDesc,
  conflict,
  isValidDateTime,
  requireClient,
  requirePackage,
  requireService,
  ruleResponse,
  toPackageDto,
  usedCredits,
} from '../derive'
import {
  API,
  apiError,
  jsonBody,
  latency,
  noContent,
  NOT_NULL,
  nowLocal,
  requireAuth,
  uuid,
  validationError,
} from './utils'

const TIME_NEEDS_EXPIRY = 'Un pacchetto a tempo richiede una data di scadenza.'
const POSITIVE = 'must be greater than 0'
const POSITIVE_OR_ZERO = 'must be greater than or equal to 0'

type Body<T> = Partial<Record<keyof T, unknown>>

function negative(value: unknown) {
  return typeof value === 'number' && value < 0
}

function notPositive(value: unknown) {
  return typeof value === 'number' && value <= 0
}

function malformed(draft: Body<PackagePurchaseDraft & PackageUpdateDraft>): boolean {
  return (
    (draft.purchasedOn != null && !isValidDateTime(draft.purchasedOn)) ||
    (draft.expiresOn != null && !isValidDateTime(draft.expiresOn)) ||
    (draft.invoiceDate != null && !isValidDateTime(draft.invoiceDate)) ||
    (draft.paymentMethod != null && !isPaymentMethod(draft.paymentMethod)) ||
    (draft.kind != null && draft.kind !== 'LESSONS' && draft.kind !== 'TIME')
  )
}

function invalidJson() {
  return apiError(400, 'Bad Request', 'Corpo della richiesta non valido.')
}

function transact<T>(change: (db: MockDb) => T): T | Response {
  try {
    return transactDb(change)
  } catch (error) {
    return ruleResponse(error)
  }
}

export const packageHandlers = [
  http.get(`${API}/packages`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const clientId = new URL(request.url).searchParams.get('clientId')
    const db = getDb()
    try {
      if (clientId) requireClient(db, clientId)
    } catch (error) {
      return ruleResponse(error)
    }
    const list = db.packages
      .filter((pkg) => !clientId || pkg.clientId === clientId)
      .sort(byPurchaseDesc)
      .map((pkg) => toPackageDto(db, pkg))
    return HttpResponse.json(list)
  }),

  http.get(`${API}/packages/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    try {
      const db = getDb()
      return HttpResponse.json(toPackageDto(db, requirePackage(db, params.id)))
    } catch (error) {
      return ruleResponse(error)
    }
  }),

  http.post(`${API}/packages`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<PackagePurchaseDraft>(request)
    const invalid = validationError('purchase.draft', {
      clientId: draft.clientId == null ? NOT_NULL : undefined,
      serviceId: draft.serviceId == null ? NOT_NULL : undefined,
      priceCents: negative(draft.priceCents) ? POSITIVE_OR_ZERO : undefined,
      capacity: notPositive(draft.capacity) ? POSITIVE : undefined,
      paymentMethod: draft.paymentMethod == null ? NOT_NULL : undefined,
      kind: draft.kind == null ? NOT_NULL : undefined,
    })
    if (invalid) return invalid
    if (malformed(draft)) return invalidJson()
    const result = transact((db) => {
      const client = requireClient(db, draft.clientId)
      const service = requireService(db, draft.serviceId)
      if (service.archived) throw badRequest('Il servizio è archiviato.')
      if (draft.kind === 'TIME' && draft.expiresOn == null) throw badRequest(TIME_NEEDS_EXPIRY)
      const pkg: MockPackage = {
        id: uuid(),
        clientId: client.id,
        serviceId: service.id,
        purchasedOn: draft.purchasedOn ?? nowLocal(),
        priceCents: draft.priceCents ?? 0,
        paid: draft.paid ?? false,
        capacity: draft.capacity ?? 10,
        expiresOn: draft.expiresOn ?? null,
        notes: draft.notes ?? '',
        paymentMethod: draft.paymentMethod ?? 'CASH',
        invoiceDate: draft.invoiceDate ?? null,
        black: draft.black ?? false,
        kind: draft.kind ?? 'LESSONS',
      }
      db.packages.push(pkg)
      if (draft.paymentMethod) client.preferredPaymentMethod = draft.paymentMethod
      return toPackageDto(db, pkg)
    })
    return result instanceof Response ? result : HttpResponse.json(result, { status: 201 })
  }),
]

/** Edit and delete of a package. */
export const packageEditHandlers = [
  // Edit (Swift PackageEditor). Client, kind and service are immutable.
  http.put(`${API}/packages/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<PackageUpdateDraft>(request)
    const invalid = validationError('update.draft', {
      purchasedOn: draft.purchasedOn == null ? NOT_NULL : undefined,
      priceCents: negative(draft.priceCents) ? POSITIVE_OR_ZERO : undefined,
      capacity: notPositive(draft.capacity) ? POSITIVE : undefined,
      paymentMethod: draft.paymentMethod == null ? NOT_NULL : undefined,
    })
    if (invalid) return invalid
    if (malformed(draft)) return invalidJson()
    const result = transact((db) => {
      const pkg = requirePackage(db, params.id)
      if (pkg.kind === 'TIME' && draft.expiresOn == null) throw badRequest(TIME_NEEDS_EXPIRY)
      if (pkg.kind === 'LESSONS' && draft.capacity != null) {
        if (draft.capacity < usedCredits(db, pkg.id)) {
          throw badRequest('Il numero di lezioni non può essere inferiore a quelle già utilizzate.')
        }
        pkg.capacity = draft.capacity
      }
      pkg.purchasedOn = draft.purchasedOn ?? pkg.purchasedOn
      pkg.priceCents = draft.priceCents ?? pkg.priceCents
      pkg.paid = draft.paid ?? pkg.paid
      pkg.expiresOn = draft.expiresOn ?? null
      pkg.notes = draft.notes ?? pkg.notes
      pkg.paymentMethod = draft.paymentMethod ?? pkg.paymentMethod
      pkg.black = draft.black ?? false
      return toPackageDto(db, pkg)
    })
    return result instanceof Response ? result : HttpResponse.json(result)
  }),

  // Delete, only without used lessons and when nothing references the package.
  http.delete(`${API}/packages/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const result = transact((db) => {
      const pkg = requirePackage(db, params.id)
      if (usedCredits(db, pkg.id) > 0) {
        throw conflict('Non eliminabile: ha lezioni già utilizzate.')
      }
      const referenced =
        db.participants.some((p) => p.packageId === pkg.id) ||
        db.courseParticipants.some((e) => e.active && e.packageId === pkg.id)
      if (referenced) throw conflict('Il pacchetto è in uso in appuntamenti o corsi.')
      for (const enrollment of db.courseParticipants) {
        if (enrollment.packageId === pkg.id) enrollment.packageId = null
      }
      db.packages = db.packages.filter((p) => p.id !== pkg.id)
    })
    return result instanceof Response ? result : noContent()
  }),
]
