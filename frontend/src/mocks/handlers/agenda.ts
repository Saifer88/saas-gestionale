/**
 * `AgendaResource`: calendar, free slots, sessions with participants, unavailability; plus the
 * `GET /agenda/sessions` list. Rules and messages of `AgendaService`, `SessionService` and
 * `SchedulingService`; the client preference snapshot after a create is stored like the backend does.
 */
import { http, HttpResponse } from 'msw'
import type {
  CalendarView,
  RescheduleDraft,
  SessionDraft,
  SessionParticipantDraft,
  UnavailabilityDraft,
} from '@/api/types'
import { isPaymentMethod } from '@/features/agenda/domain/payment'
import { isSessionStatus } from '@/features/agenda/domain/status'
import { addDays, parseLocalDate, toLocalDate } from '@/lib/dates'
import { getDb, transactDb, type MockDb, type MockParticipant, type MockSession } from '../db'
import {
  calendarSlots,
  checkPackageServices,
  checkParticipantRefs,
  checkParticipantsBookable,
  checkPlannedSlot,
  checkTransition,
  enforceCompletion,
  findConflict,
  fromWall,
  isValidDateTime,
  missing,
  requireClient,
  requireCourse,
  requireService,
  requireSession,
  RuleError,
  ruleResponse,
  badRequest,
  sessionDetail,
  wall,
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

const POSITIVE = 'must be greater than 0'
const POSITIVE_OR_ZERO = 'must be greater than or equal to 0'
const CALENDAR_VIEWS: readonly CalendarView[] = ['DAY', 'WEEK', 'MONTH']

/** Gestionale agenda working hours and slot step (`gestionale.agenda.*` defaults). */
const DAY_START = '07:00:00'
const DAY_END = '21:00:00'
const SLOT_STEP_MINUTES = 30

type Body<T> = Partial<Record<keyof T, unknown>>

function invalidJson() {
  return apiError(400, 'Bad Request', 'Corpo della richiesta non valido.')
}

/** Bean Validation of `SessionDraftDto` (+ nested participants). */
function validateSession(prefix: string, draft: Body<SessionDraft>) {
  const violations: Record<string, string | undefined> = {
    startDate: draft.startDate == null ? NOT_NULL : undefined,
    durationMinutes:
      typeof draft.durationMinutes === 'number' && draft.durationMinutes <= 0
        ? POSITIVE
        : undefined,
  }
  if (Array.isArray(draft.participants)) {
    draft.participants.forEach((raw: unknown, index) => {
      const participant = (raw ?? {}) as Body<SessionParticipantDraft>
      violations[`participants[${String(index)}].clientId`] =
        participant.clientId == null ? NOT_NULL : undefined
      violations[`participants[${String(index)}].priceCents`] =
        typeof participant.priceCents === 'number' && participant.priceCents < 0
          ? POSITIVE_OR_ZERO
          : undefined
    })
  }
  return validationError(prefix, violations)
}

function validateParticipant(prefix: string, draft: Body<SessionParticipantDraft>) {
  return validationError(prefix, {
    clientId: draft.clientId == null ? NOT_NULL : undefined,
    priceCents:
      typeof draft.priceCents === 'number' && draft.priceCents < 0 ? POSITIVE_OR_ZERO : undefined,
  })
}

/** Jackson-level checks (types, enums) the Java DTOs would reject with a 400. */
function malformedSession(draft: Body<SessionDraft>): boolean {
  if (!isValidDateTime(draft.startDate)) return true
  if (draft.status != null && !isSessionStatus(draft.status)) return true
  if (draft.invoiceDate != null && !isValidDateTime(draft.invoiceDate)) return true
  if (draft.participants != null && !Array.isArray(draft.participants)) return true
  return (Array.isArray(draft.participants) ? draft.participants : []).some((raw: unknown) => {
    const p = (raw ?? {}) as Body<SessionParticipantDraft>
    return p.paymentMethod != null && !isPaymentMethod(p.paymentMethod)
  })
}

/** `AgendaMapper.applySessionDraft`: null keeps, except serviceId/courseId/invoiceDate (null clears). */
function applySessionDraft(session: MockSession, draft: Partial<SessionDraft>) {
  session.startDate = draft.startDate ?? session.startDate
  session.durationMinutes = draft.durationMinutes ?? session.durationMinutes
  session.serviceId = draft.serviceId ?? null
  session.courseId = draft.courseId ?? null
  session.notes = draft.notes ?? session.notes
  session.status = draft.status ?? session.status
  session.invoiceDate = draft.invoiceDate ?? null
}

/**
 * `AgendaMapper.applyParticipantDraft`: null `packageId` clears, null `paymentMethod` keeps;
 * `priceCents`/`paid`/`black` are Java primitives (absent → 0/false).
 */
function applyParticipantDraft(
  participant: MockParticipant,
  draft: Partial<SessionParticipantDraft>,
) {
  participant.clientId = draft.clientId ?? participant.clientId
  participant.priceCents = draft.priceCents ?? 0
  participant.packageId = draft.packageId ?? null
  participant.paymentMethod = draft.paymentMethod ?? participant.paymentMethod
  participant.paid = draft.paid ?? false
  participant.black = draft.black ?? false
}

function newParticipant(
  sessionId: string,
  draft: Partial<SessionParticipantDraft>,
): MockParticipant {
  const participant: MockParticipant = {
    id: uuid(),
    sessionId,
    clientId: '',
    priceCents: 0,
    packageId: null,
    paymentMethod: 'CASH',
    paid: false,
    black: false,
  }
  applyParticipantDraft(participant, draft)
  return participant
}

/** `AgendaService.checkReferences`: service, course, each participant (404 / 400). */
function checkReferences(db: MockDb, draft: Partial<SessionDraft>) {
  if (draft.serviceId != null) requireService(db, draft.serviceId)
  if (draft.courseId != null) requireCourse(db, draft.courseId)
  for (const participant of draft.participants ?? []) {
    checkParticipantRefs(db, participant, draft.startDate ?? '')
  }
}

function insertParticipants(
  db: MockDb,
  sessionId: string,
  drafts: SessionParticipantDraft[] | undefined,
) {
  for (const draft of drafts ?? []) db.participants.push(newParticipant(sessionId, draft))
}

/**
 * Snapshot the first participant's choices; leave configured service and rate untouched.
 */
function snapshotPreferences(db: MockDb, session: MockSession) {
  if (session.courseId !== null) return
  const first = db.participants.find((p) => p.sessionId === session.id)
  const client = first && db.clients.find((c) => c.id === first.clientId)
  if (!first || !client) return
  for (const payer of db.participants.filter((p) => p.sessionId === session.id && !p.packageId)) {
    requireClient(db, payer.clientId).preferredPaymentMethod = payer.paymentMethod
  }
  client.lastAppointmentServiceId = session.serviceId
  client.preferredPackageId = first.packageId
  client.preferredTime = `${session.startDate.slice(11, 16)}:00`
  client.preferredDurationMinutes = session.durationMinutes
  client.preferredPriceCents = first.priceCents
  client.updatedAt = nowLocal()
}

function requireParticipant(db: MockDb, sessionId: unknown, participantId: unknown) {
  const participant = db.participants.find(
    (p) => p.id === participantId && p.sessionId === sessionId,
  )
  if (!participant) throw missing('SessionParticipant', participantId)
  return participant
}

function validateUnavailability(prefix: string, draft: Body<UnavailabilityDraft>) {
  return validationError(prefix, {
    startDate: draft.startDate == null ? NOT_NULL : undefined,
    endDate: draft.endDate == null ? NOT_NULL : undefined,
  })
}

function checkRange(draft: Partial<UnavailabilityDraft>) {
  if (wall(draft.endDate ?? '') <= wall(draft.startDate ?? '')) {
    throw badRequest("La fine deve essere successiva all'inizio.")
  }
}

/** Runs a write like a `@Transactional` service method: rule errors roll back and map to ApiError. */
function transact<T>(change: (db: MockDb) => T): T | Response {
  try {
    return transactDb(change)
  } catch (error) {
    return ruleResponse(error)
  }
}

function createSession(db: MockDb, draft: Partial<SessionDraft>) {
  checkReferences(db, draft)
  const session: MockSession = {
    id: uuid(),
    startDate: '',
    durationMinutes: 60,
    serviceId: null,
    courseId: null,
    notes: '',
    status: 'PLANNED',
    invoiceDate: null,
  }
  applySessionDraft(session, draft)
  checkPlannedSlot(db, session)
  db.sessions.push(session)
  insertParticipants(db, session.id, draft.participants)
  checkPackageServices(db, session)
  enforceCompletion(db, session)
  snapshotPreferences(db, session)
  return sessionDetail(db, session)
}

function inclusiveDayRange(from: string | null, to: string | null): [number, number] {
  const start = from ? parseLocalDate(from) : null
  const end = to ? parseLocalDate(to) : null
  return [
    start ? wall(start) : Number.NEGATIVE_INFINITY,
    end ? wall(addDays(end, 1)) : Number.POSITIVE_INFINITY,
  ]
}

export const agendaHandlers = [
  http.get(`${API}/agenda`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const params = new URL(request.url).searchParams
    const view = (params.get('view') ?? 'WEEK') as CalendarView
    const reference = params.get('reference')
    const day = reference ? parseLocalDate(reference) : new Date()
    if (!CALENDAR_VIEWS.includes(view) || !day) {
      return apiError(400, 'Bad Request', 'Parametri non validi.')
    }
    return HttpResponse.json(calendarSlots(getDb(), view, day))
  }),

  http.get(`${API}/agenda/free-slots`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const params = new URL(request.url).searchParams
    const date = params.get('date') ?? toLocalDate(new Date())
    const duration = Number(params.get('durationMinutes') ?? 60)
    if (!parseLocalDate(date) || !Number.isInteger(duration)) {
      return apiError(400, 'Bad Request', 'Parametri non validi.')
    }
    if (duration <= 0) return apiError(400, 'Bad Request', 'La durata deve essere positiva.')
    const db = getDb()
    const open = wall(`${date}T${DAY_START}`)
    const close = wall(`${date}T${DAY_END}`)
    const slots = []
    for (let t = open; t + duration * 60_000 <= close; t += SLOT_STEP_MINUTES * 60_000) {
      const start = fromWall(t)
      if (findConflict(db, start, duration) === null) {
        slots.push({ start, end: fromWall(t + duration * 60_000) })
      }
    }
    return HttpResponse.json(slots)
  }),

  http.get(`${API}/agenda/sessions/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    try {
      const db = getDb()
      return HttpResponse.json(sessionDetail(db, requireSession(db, params.id)))
    } catch (error) {
      return ruleResponse(error)
    }
  }),

  http.post(`${API}/agenda/sessions`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const raw = await jsonBody<SessionDraft>(request)
    const invalid = validateSession('createSession.draft', raw)
    if (invalid) return invalid
    if (malformedSession(raw)) return invalidJson()
    const result = transact((db) => createSession(db, raw))
    return result instanceof Response ? result : HttpResponse.json(result, { status: 201 })
  }),

  http.post(`${API}/agenda/sessions/batch`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const { sessions } = await jsonBody<{ sessions: SessionDraft[] }>(request)
    if (!Array.isArray(sessions) || sessions.length < 1 || sessions.length > 30) return invalidJson()
    const rows: readonly unknown[] = sessions
    for (const [index, row] of rows.entries()) {
      if (row == null || typeof row !== 'object') return invalidJson()
      const draft: Body<SessionDraft> = row
      const invalid = validateSession(`createSessionBatch.draft.sessions[${String(index)}]`, draft)
      if (invalid) return invalid
      if (malformedSession(draft)) return invalidJson()
    }
    const result = transact((db) => sessions.map((draft, index) => {
      try {
        if (draft.status !== 'PLANNED') throw badRequest('La lezione deve essere programmata.')
        return createSession(db, draft)
      } catch (error) {
        if (error instanceof RuleError && error.status !== 404) {
          throw new RuleError(error.status, error.message, [String(index)], 'SESSION_BATCH_ROW')
        }
        throw error
      }
    }))
    return result instanceof Response ? result : HttpResponse.json(result, { status: 201 })
  }),

  http.put(`${API}/agenda/sessions/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const raw = await jsonBody<SessionDraft>(request)
    const invalid = validateSession('updateSession.draft', raw)
    if (invalid) return invalid
    if (malformedSession(raw)) return invalidJson()
    const draft = raw
    const result = transact((db) => {
      const session = requireSession(db, params.id)
      checkReferences(db, draft)
      const before = session.status
      const startBefore = session.startDate
      applySessionDraft(session, draft)
      checkTransition(before, session.status)
      checkPlannedSlot(db, session)
      if (draft.participants) {
        db.participants = db.participants.filter((p) => p.sessionId !== session.id)
        insertParticipants(db, session.id, draft.participants)
      } else if (session.startDate !== startBefore) {
        checkParticipantsBookable(db, session)
      }
      checkPackageServices(db, session)
      enforceCompletion(db, session)
      return sessionDetail(db, session)
    })
    return result instanceof Response ? result : HttpResponse.json(result)
  }),

  http.delete(`${API}/agenda/sessions/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const result = transact((db) => {
      const session = requireSession(db, params.id)
      db.participants = db.participants.filter((p) => p.sessionId !== session.id)
      db.sessions = db.sessions.filter((s) => s.id !== session.id)
    })
    return result instanceof Response ? result : noContent()
  }),

  http.post(`${API}/agenda/sessions/:id/complete`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const result = transact((db) => {
      const paid = new URL(request.url).searchParams.get('paid')
      if (paid !== null && paid !== 'true' && paid !== 'false') {
        throw badRequest('Parametri non validi.')
      }
      const session = requireSession(db, params.id)
      if (session.status !== 'COMPLETED') {
        checkTransition(session.status, 'COMPLETED')
        session.status = 'COMPLETED'
        enforceCompletion(db, session)
      }
      if (paid !== null) {
        for (const p of db.participants) {
          if (p.sessionId === session.id && p.packageId == null) p.paid = paid === 'true'
        }
      }
      return sessionDetail(db, session)
    })
    return result instanceof Response ? result : HttpResponse.json(result)
  }),

  http.post(`${API}/agenda/sessions/:id/reschedule`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<RescheduleDraft>(request)
    const invalid = validationError('rescheduleSession.draft', {
      startDate: draft.startDate == null ? NOT_NULL : undefined,
      durationMinutes:
        typeof draft.durationMinutes === 'number' && draft.durationMinutes <= 0
          ? POSITIVE
          : undefined,
    })
    if (invalid) return invalid
    if (!isValidDateTime(draft.startDate)) return invalidJson()
    const result = transact((db) => {
      const session = requireSession(db, params.id)
      if (session.status !== 'PLANNED' && session.status !== 'PROVISIONAL') {
        throw badRequest('Solo una sessione pianificata o provvisoria può essere spostata.')
      }
      session.startDate = draft.startDate ?? session.startDate
      if (draft.durationMinutes != null) session.durationMinutes = draft.durationMinutes
      checkParticipantsBookable(db, session)
      checkPlannedSlot(db, session)
      return sessionDetail(db, session)
    })
    return result instanceof Response ? result : HttpResponse.json(result)
  }),

  http.post(`${API}/agenda/sessions/:id/participants`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<SessionParticipantDraft>(request)
    const invalid = validateParticipant('addParticipant.draft', draft)
    if (invalid) return invalid
    const result = transact((db) => {
      const session = requireSession(db, params.id)
      checkParticipantRefs(db, draft, session.startDate)
      const participant = newParticipant(session.id, draft)
      db.participants.push(participant)
      checkPackageServices(db, session)
      enforceCompletion(db, session)
      return { ...participant }
    })
    return result instanceof Response ? result : HttpResponse.json(result, { status: 201 })
  }),

  http.put(
    `${API}/agenda/sessions/:id/participants/:participantId`,
    async ({ request, params }) => {
      await latency()
      const unauthorized = requireAuth(request)
      if (unauthorized) return unauthorized
      const draft = await jsonBody<SessionParticipantDraft>(request)
      const invalid = validateParticipant('updateParticipant.draft', draft)
      if (invalid) return invalid
      const result = transact((db) => {
        const session = requireSession(db, params.id)
        const participant = requireParticipant(db, session.id, params.participantId)
        checkParticipantRefs(db, draft, session.startDate)
        applyParticipantDraft(participant, draft)
        checkPackageServices(db, session)
        enforceCompletion(db, session)
        return { ...participant }
      })
      return result instanceof Response ? result : HttpResponse.json(result)
    },
  ),

  http.delete(
    `${API}/agenda/sessions/:id/participants/:participantId`,
    async ({ request, params }) => {
      await latency()
      const unauthorized = requireAuth(request)
      if (unauthorized) return unauthorized
      const result = transact((db) => {
        const session = requireSession(db, params.id)
        const participant = requireParticipant(db, session.id, params.participantId)
        db.participants = db.participants.filter((p) => p.id !== participant.id)
      })
      return result instanceof Response ? result : noContent()
    },
  ),

  http.get(`${API}/agenda/unavailabilities/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const block = getDb().unavailabilities.find((u) => u.id === params.id)
    return block ? HttpResponse.json(block) : ruleResponse(missing('Unavailability', params.id))
  }),

  http.post(`${API}/agenda/unavailabilities`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<UnavailabilityDraft>(request)
    const invalid = validateUnavailability('createUnavailability.draft', draft)
    if (invalid) return invalid
    if (!isValidDateTime(draft.startDate) || !isValidDateTime(draft.endDate)) return invalidJson()
    const result = transact((db) => {
      checkRange(draft)
      const block = {
        id: uuid(),
        startDate: draft.startDate ?? '',
        endDate: draft.endDate ?? '',
        reason: draft.reason ?? '',
        allDay: draft.allDay ?? false,
        notes: draft.notes ?? '',
      }
      db.unavailabilities.push(block)
      return { ...block }
    })
    return result instanceof Response ? result : HttpResponse.json(result, { status: 201 })
  }),

  http.put(`${API}/agenda/unavailabilities/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<UnavailabilityDraft>(request)
    const invalid = validateUnavailability('updateUnavailability.draft', draft)
    if (invalid) return invalid
    if (!isValidDateTime(draft.startDate) || !isValidDateTime(draft.endDate)) return invalidJson()
    const result = transact((db) => {
      const block = db.unavailabilities.find((u) => u.id === params.id)
      if (!block) throw missing('Unavailability', params.id)
      checkRange(draft)
      block.startDate = draft.startDate ?? block.startDate
      block.endDate = draft.endDate ?? block.endDate
      block.reason = draft.reason ?? block.reason
      block.allDay = draft.allDay ?? false
      block.notes = draft.notes ?? block.notes
      return { ...block }
    })
    return result instanceof Response ? result : HttpResponse.json(result)
  }),

  http.delete(`${API}/agenda/unavailabilities/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const result = transact((db) => {
      if (!db.unavailabilities.some((u) => u.id === params.id)) {
        throw missing('Unavailability', params.id)
      }
      db.unavailabilities = db.unavailabilities.filter((u) => u.id !== params.id)
    })
    return result instanceof Response ? result : noContent()
  }),
]

/** `GET /agenda/sessions`. */
export const agendaSessionListHandlers = [
  // Session list for client history, package uses/bookings and course occurrences.
  http.get(`${API}/agenda/sessions`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const params = new URL(request.url).searchParams
    const clientId = params.get('clientId')
    const packageId = params.get('packageId')
    const courseId = params.get('courseId')
    const status = params.get('status')
    if (status !== null && !isSessionStatus(status)) {
      return apiError(400, 'Bad Request', 'Parametri non validi.')
    }
    const [from, to] = inclusiveDayRange(params.get('from'), params.get('to'))
    const db = getDb()
    const list = db.sessions
      .filter((session) => {
        const start = wall(session.startDate)
        if (start < from || start >= to) return false
        if (courseId && session.courseId !== courseId) return false
        if (status && session.status !== status) return false
        if (!clientId && !packageId) return true
        return db.participants.some(
          (p) =>
            p.sessionId === session.id &&
            (!clientId || p.clientId === clientId) &&
            (!packageId || p.packageId === packageId),
        )
      })
      .sort((a, b) => wall(b.startDate) - wall(a.startDate))
      .map((session) => sessionDetail(db, session))
    return HttpResponse.json(list)
  }),
]

/** Non-cancelled sessions starting on `day`, by start (push test payloads). */
export function sessionsOfDay(db: MockDb, day: Date): MockSession[] {
  const from = wall(new Date(day.getFullYear(), day.getMonth(), day.getDate()))
  const to = wall(addDays(new Date(day.getFullYear(), day.getMonth(), day.getDate()), 1))
  return db.sessions
    .filter((s) => s.status !== 'CANCELLED')
    .filter((s) => {
      const start = wall(s.startDate)
      return start >= from && start < to
    })
    .sort((a, b) => wall(a.startDate) - wall(b.startDate))
}
