/**
 * `CourseResource`: course templates, enrollments, occurrence generation; rules and messages of
 * `CourseService`. Two rules: an enrollment is propagated to the course's future PLANNED
 * occurrences (unenroll removes it), and generation skips enrollments whose package is expired
 * at the occurrence.
 */
import { http, HttpResponse } from 'msw'
import type {
  CourseDetail,
  CourseDraft,
  CourseEnrollmentDraft,
  CourseOccurrences,
  CourseSummary,
  OccurrenceGenerationDraft,
} from '@/api/types'
import { addDays, parseLocalDate, parseTime, toLocalDate } from '@/lib/dates'
import { getDb, transactDb, type MockCourse, type MockDb } from '../db'
import {
  activeEnrollments,
  badRequest,
  checkServiceMatch,
  conflict,
  findConflict,
  isExpired,
  missing,
  requireClient,
  requireCourse,
  requirePackage,
  requireService,
  ruleResponse,
  wall,
} from '../derive'
import {
  API,
  apiError,
  isBlank,
  jsonBody,
  latency,
  noContent,
  NOT_BLANK,
  NOT_NULL,
  nowLocal,
  requireAuth,
  uuid,
  validationError,
} from './utils'

const POSITIVE = 'must be greater than 0'

type Body<T> = Partial<Record<keyof T, unknown>>

function transact<T>(change: (db: MockDb) => T): T | Response {
  try {
    return transactDb(change)
  } catch (error) {
    return ruleResponse(error)
  }
}

function summary(db: MockDb, course: MockCourse): CourseSummary {
  return {
    id: course.id,
    name: course.name,
    weekday: course.weekday,
    startTime: course.startTime,
    durationMinutes: course.durationMinutes,
    maxCapacity: course.maxCapacity,
    location: course.location,
    serviceId: course.serviceId,
    active: course.active,
    enrolledCount: activeEnrollments(db, course.id).length,
  }
}

function detail(db: MockDb, course: MockCourse): CourseDetail {
  return { ...course, participants: activeEnrollments(db, course.id).map((p) => ({ ...p })) }
}

/** `HH:mm[:ss]` → `HH:mm:ss` (Jackson `LocalTime`), `null` when malformed. */
function normalizeTime(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const minutes = parseTime(value)
  if (minutes === null) return null
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`
}

function validateCourse(prefix: string, draft: Body<CourseDraft>) {
  const weekday = draft.weekday
  return validationError(prefix, {
    name: isBlank(draft.name) ? NOT_BLANK : undefined,
    weekday:
      weekday == null
        ? NOT_NULL
        : typeof weekday === 'number' && weekday < 1
          ? 'must be greater than or equal to 1'
          : typeof weekday === 'number' && weekday > 7
            ? 'must be less than or equal to 7'
            : undefined,
    startTime: draft.startTime == null ? NOT_NULL : undefined,
    durationMinutes:
      typeof draft.durationMinutes === 'number' && draft.durationMinutes <= 0
        ? POSITIVE
        : undefined,
    maxCapacity:
      typeof draft.maxCapacity === 'number' && draft.maxCapacity <= 0 ? POSITIVE : undefined,
  })
}

/** `CourseMapper.applyDraft`: null keeps, except `serviceId` (null clears). */
function applyDraft(course: MockCourse, draft: Partial<CourseDraft>, startTime: string) {
  course.name = String(draft.name)
  course.weekday = Number(draft.weekday)
  course.startTime = startTime
  course.durationMinutes = draft.durationMinutes ?? course.durationMinutes
  course.maxCapacity = draft.maxCapacity ?? course.maxCapacity
  course.location = draft.location ?? course.location
  course.serviceId = draft.serviceId ?? null
  course.notes = draft.notes ?? course.notes
}

/** Future (start after now) PLANNED occurrences of a course. */
function futurePlanned(db: MockDb, courseId: string) {
  const now = wall(nowLocal())
  return db.sessions.filter(
    (s) => s.courseId === courseId && s.status === 'PLANNED' && wall(s.startDate) > now,
  )
}

export const courseHandlers = [
  http.get(`${API}/courses`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const includeInactive = new URL(request.url).searchParams.get('includeInactive') === 'true'
    const list = getDb()
      .courses.filter((course) => includeInactive || course.active)
      .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime))
      .map((course) => summary(getDb(), course))
    return HttpResponse.json(list)
  }),

  http.get(`${API}/courses/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    try {
      const db = getDb()
      return HttpResponse.json(detail(db, requireCourse(db, params.id)))
    } catch (error) {
      return ruleResponse(error)
    }
  }),

  http.post(`${API}/courses`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<CourseDraft>(request)
    const invalid = validateCourse('create.draft', draft)
    if (invalid) return invalid
    const startTime = normalizeTime(draft.startTime)
    if (!startTime) return apiError(400, 'Bad Request', 'Corpo della richiesta non valido.')
    const result = transact((db) => {
      if (draft.serviceId != null) requireService(db, draft.serviceId)
      const course: MockCourse = {
        id: uuid(),
        name: '',
        weekday: 1,
        startTime,
        durationMinutes: 60,
        maxCapacity: 10,
        location: '',
        serviceId: null,
        active: true,
        notes: '',
      }
      applyDraft(course, draft, startTime)
      db.courses.push(course)
      return detail(db, course)
    })
    return result instanceof Response ? result : HttpResponse.json(result, { status: 201 })
  }),

  http.put(`${API}/courses/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<CourseDraft>(request)
    const invalid = validateCourse('update.draft', draft)
    if (invalid) return invalid
    const startTime = normalizeTime(draft.startTime)
    if (!startTime) return apiError(400, 'Bad Request', 'Corpo della richiesta non valido.')
    const result = transact((db) => {
      const course = requireCourse(db, params.id)
      if (draft.serviceId != null) requireService(db, draft.serviceId)
      const enrolled = activeEnrollments(db, course.id)
      if (draft.maxCapacity != null && draft.maxCapacity < enrolled.length) {
        throw badRequest('La capienza è inferiore agli iscritti attivi.')
      }
      const serviceId = draft.serviceId ?? null
      if (serviceId !== course.serviceId) {
        for (const enrollment of enrolled) {
          if (enrollment.packageId) {
            checkServiceMatch(requirePackage(db, enrollment.packageId), serviceId)
          }
        }
      }
      applyDraft(course, draft, startTime)
      return detail(db, course)
    })
    return result instanceof Response ? result : HttpResponse.json(result)
  }),

  http.delete(`${API}/courses/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const result = transact((db) => {
      const course = requireCourse(db, params.id)
      course.active = false
      for (const session of futurePlanned(db, course.id)) session.status = 'CANCELLED'
    })
    return result instanceof Response ? result : noContent()
  }),

  http.post(`${API}/courses/:id/restore`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const result = transact((db) => {
      requireCourse(db, params.id).active = true
    })
    return result instanceof Response ? result : noContent()
  }),

  http.post(`${API}/courses/:id/occurrences`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<OccurrenceGenerationDraft>(request)
    const invalid = validationError('generateOccurrences.draft', {
      from: draft.from == null ? NOT_NULL : undefined,
      to: draft.to == null ? NOT_NULL : undefined,
    })
    if (invalid) return invalid
    const from = parseLocalDate(draft.from)
    const to = parseLocalDate(draft.to)
    if (!from || !to) return apiError(400, 'Bad Request', 'Corpo della richiesta non valido.')
    const result = transact((db): CourseOccurrences => {
      const course = requireCourse(db, params.id)
      if (to.getTime() < from.getTime())
        throw badRequest("La fine deve essere successiva all'inizio.")
      if (to.getTime() > addDays(from, 26 * 7).getTime())
        throw badRequest('Intervallo massimo 26 settimane.')
      if (!course.active) throw badRequest('Il corso non è attivo.')
      const enrolled = activeEnrollments(db, course.id)
      const created: CourseOccurrences['created'] = []
      const skipped: CourseOccurrences['skipped'] = []
      for (let day = from; day.getTime() <= to.getTime(); day = addDays(day, 1)) {
        const isoWeekday = ((day.getDay() + 6) % 7) + 1
        if (isoWeekday !== course.weekday) continue
        const startDate = `${toLocalDate(day)}T${course.startTime}`
        if (db.sessions.some((s) => s.courseId === course.id && s.startDate === startDate)) {
          skipped.push({ startDate, reason: 'ALREADY_EXISTS' })
          continue
        }
        const found = findConflict(db, startDate, course.durationMinutes)
        if (found) {
          skipped.push({ startDate, reason: found === 'OVERLAP' ? 'OVERLAP' : 'UNAVAILABLE' })
          continue
        }
        const sessionId = uuid()
        db.sessions.push({
          id: sessionId,
          startDate,
          durationMinutes: course.durationMinutes,
          serviceId: course.serviceId,
          courseId: course.id,
          notes: '',
          status: 'PLANNED',
          invoiceDate: null,
        })
        for (const enrollment of enrolled) {
          const pkg = enrollment.packageId
            ? db.packages.find((p) => p.id === enrollment.packageId)
            : undefined
          // An enrollment whose package is expired at the occurrence is not added.
          if (pkg && isExpired(pkg, startDate)) continue
          db.participants.push({
            id: uuid(),
            sessionId,
            clientId: enrollment.clientId,
            priceCents: 0,
            packageId: enrollment.packageId,
            paymentMethod: 'CASH',
            paid: false,
            black: false,
          })
        }
        created.push({ sessionId, startDate })
      }
      return { courseId: course.id, created, skipped }
    })
    return result instanceof Response ? result : HttpResponse.json(result)
  }),

  http.post(`${API}/courses/:id/participants`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<CourseEnrollmentDraft>(request)
    const invalid = validationError('enroll.draft', {
      clientId: draft.clientId == null ? NOT_NULL : undefined,
      packageId: draft.packageId == null ? NOT_NULL : undefined,
    })
    if (invalid) return invalid
    const result = transact((db) => {
      const course = requireCourse(db, params.id)
      const client = requireClient(db, draft.clientId)
      const pkg = requirePackage(db, draft.packageId)
      if (pkg.clientId !== client.id) throw badRequest('Il pacchetto non appartiene al cliente.')
      checkServiceMatch(pkg, course.serviceId)
      let enrollment = db.courseParticipants.find(
        (p) => p.courseId === course.id && p.clientId === client.id,
      )
      if (enrollment?.active) throw conflict('Il cliente è già iscritto al corso.')
      if (activeEnrollments(db, course.id).length >= course.maxCapacity) {
        throw badRequest('Corso al completo.')
      }
      if (!enrollment) {
        enrollment = {
          id: uuid(),
          courseId: course.id,
          clientId: client.id,
          joinedOn: '',
          packageId: null,
          active: true,
          notes: '',
        }
        db.courseParticipants.push(enrollment)
      }
      enrollment.packageId = pkg.id
      enrollment.notes = draft.notes ?? enrollment.notes
      enrollment.active = true
      enrollment.joinedOn = draft.joinedOn ?? nowLocal()
      // Propagate to the future PLANNED occurrences where the package is still valid.
      for (const session of futurePlanned(db, course.id)) {
        if (isExpired(pkg, session.startDate)) continue
        if (db.participants.some((p) => p.sessionId === session.id && p.clientId === client.id)) {
          continue
        }
        db.participants.push({
          id: uuid(),
          sessionId: session.id,
          clientId: client.id,
          priceCents: 0,
          packageId: pkg.id,
          paymentMethod: 'CASH',
          paid: false,
          black: false,
        })
      }
      return { ...enrollment }
    })
    return result instanceof Response ? result : HttpResponse.json(result, { status: 201 })
  }),

  http.delete(`${API}/courses/:id/participants/:participantId`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const result = transact((db) => {
      const course = requireCourse(db, params.id)
      const enrollment = db.courseParticipants.find(
        (p) => p.id === params.participantId && p.courseId === course.id,
      )
      if (!enrollment) throw missing('CourseParticipant', params.participantId)
      enrollment.active = false
      // Remove the client from the course's future PLANNED occurrences.
      const future = new Set(futurePlanned(db, course.id).map((s) => s.id))
      db.participants = db.participants.filter(
        (p) => !(future.has(p.sessionId) && p.clientId === enrollment.clientId),
      )
    })
    return result instanceof Response ? result : noContent()
  }),
]
