/**
 * Derived data and business rules of the mock backend, ported from the Quarkus services:
 * credits (`PackageService`), client history and balance (`AccountService`), slot checks
 * (`SchedulingService`, half-open intervals, PLANNED only), status transitions and the
 * completion check (`SessionService`), calendar slots (`AgendaService.calendar`).
 *
 * Rules throw {@link RuleError}; handlers turn it into the backend `ApiError` response with
 * {@link ruleResponse}. Messages are the backend ones, verbatim.
 */
import type {
  CalendarSlot,
  CalendarView,
  ClientDetail,
  ClientSummary,
  HistoryEntry,
  LessonPackage,
  LocalDateTime,
  SessionDetail,
  SessionParticipant,
  SessionStatus,
  Uuid,
} from '@/api/types'
import { transitionError } from '@/features/agenda/domain/status'
import { addDays, parseLocalDateTime, startOfWeekMonday } from '@/lib/dates'
import type {
  MockClient,
  MockCourse,
  MockCourseParticipant,
  MockDb,
  MockPackage,
  MockSession,
} from './db'
import { apiError } from './handlers/utils'

// ---- errors ----

const REASONS = { 400: 'Bad Request', 404: 'Not Found', 409: 'Conflict' } as const

/** A failed business rule (`BusinessRuleException` / `NotFoundException`). */
export class RuleError extends Error {
  readonly status: keyof typeof REASONS

  constructor(
    status: keyof typeof REASONS,
    message: string,
    readonly details: string[] = [],
    readonly code?: string,
  ) {
    super(message)
    this.status = status
  }
}

export const badRequest = (message: string) => new RuleError(400, message)
export const conflict = (message: string) => new RuleError(409, message)
/** `NotFoundException.of(entity, id)`: "TrainingSession not found: <id>". */
export const missing = (entity: string, id: unknown) =>
  new RuleError(404, `${entity} not found: ${String(id)}`)

/** The `ApiError` response of a {@link RuleError}; rethrows anything else. */
export function ruleResponse(error: unknown): Response {
  if (error instanceof RuleError) {
    return apiError(error.status, REASONS[error.status], error.message, error.details, error.code)
  }
  throw error
}

// ---- wall-clock time (LocalDateTime arithmetic without DST jumps) ----

const MINUTE = 60_000

/** A `LocalDateTime` as UTC milliseconds of the same wall-clock reading (`NaN` if invalid). */
export function wall(value: LocalDateTime | Date): number {
  const date = typeof value === 'string' ? parseLocalDateTime(value) : value
  if (!date) return Number.NaN
  return Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
  )
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0')

/** Back from {@link wall} to `"YYYY-MM-DDTHH:mm:ss"`. */
export function fromWall(ms: number): LocalDateTime {
  const d = new Date(ms)
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(
    d.getUTCHours(),
  )}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
}

/** `start + minutes` as a `LocalDateTime`. */
export function plusMinutes(start: LocalDateTime, minutes: number): LocalDateTime {
  return fromWall(wall(start) + minutes * MINUTE)
}

export function isValidDateTime(value: unknown): value is LocalDateTime {
  return typeof value === 'string' && !Number.isNaN(wall(value))
}

// ---- lookups ----

export function requireClient(db: MockDb, id: unknown): MockClient {
  const client = db.clients.find((c) => c.id === id)
  if (!client) throw missing('Client', id)
  return client
}

export function requirePackage(db: MockDb, id: unknown): MockPackage {
  const pkg = db.packages.find((p) => p.id === id)
  if (!pkg) throw missing('LessonPackage', id)
  return pkg
}

export function requireSession(db: MockDb, id: unknown): MockSession {
  const session = db.sessions.find((s) => s.id === id)
  if (!session) throw missing('TrainingSession', id)
  return session
}

export function requireCourse(db: MockDb, id: unknown): MockCourse {
  const course = db.courses.find((c) => c.id === id)
  if (!course) throw missing('Course', id)
  return course
}

export function requireService(db: MockDb, id: unknown) {
  const service = db.services.find((s) => s.id === id)
  if (!service) throw missing('TrainingService', id)
  return service
}

export function participantsOf(db: MockDb, sessionId: Uuid): SessionParticipant[] {
  return db.participants.filter((p) => p.sessionId === sessionId)
}

// ---- packages (PackageService) ----

/**
 * Used credits of a package: participants carrying it whose session is COMPLETED, ignoring
 * `excludeSessionId`. TIME packages count too (the backend counts every completed use).
 */
export function usedCredits(db: MockDb, packageId: Uuid, excludeSessionId: Uuid | null = null) {
  return countCredits(db, packageId, ['COMPLETED'], excludeSessionId)
}

function countCredits(
  db: MockDb,
  packageId: Uuid,
  statuses: readonly MockDb['sessions'][number]['status'][],
  excludeSessionId: Uuid | null = null,
) {
  const sessions = new Set(
    db.sessions
      .filter((s) => statuses.includes(s.status) && s.id !== excludeSessionId)
      .map((s) => s.id),
  )
  return db.participants.filter((p) => p.packageId === packageId && sessions.has(p.sessionId))
    .length
}

/** `true` when the package has an expiry strictly before `at` (`PackageService.isExpired`). */
export function isExpired(pkg: Pick<MockPackage, 'expiresOn'>, at: LocalDateTime): boolean {
  return pkg.expiresOn !== null && wall(pkg.expiresOn) < wall(at)
}

/** A package with its derived counters, as `LessonPackageDto` (internal flags stripped). */
export function toPackageDto(db: MockDb, pkg: MockPackage): LessonPackage {
  const used = usedCredits(db, pkg.id)
  return {
    id: pkg.id,
    clientId: pkg.clientId,
    serviceId: pkg.serviceId,
    purchasedOn: pkg.purchasedOn,
    priceCents: pkg.priceCents,
    paid: pkg.paid,
    capacity: pkg.capacity,
    expiresOn: pkg.expiresOn,
    notes: pkg.notes,
    paymentMethod: pkg.paymentMethod,
    invoiceDate: pkg.invoiceDate,
    black: pkg.black,
    kind: pkg.kind,
    usedCredits: used,
    remainingCredits: pkg.capacity - used,
    bookedCredits: countCredits(db, pkg.id, ['PLANNED', 'PROVISIONAL']),
  }
}

/** Newest purchase first (`LessonPackageRepository` `Sort.descending("purchasedOn")`). */
export function byPurchaseDesc(a: MockPackage, b: MockPackage): number {
  return wall(b.purchasedOn) - wall(a.purchasedOn)
}

/** `PackageService.checkServiceMatch`. */
export function checkServiceMatch(pkg: MockPackage, serviceId: Uuid | null): void {
  if (pkg.serviceId !== serviceId) {
    throw badRequest('Il pacchetto non è valido per il servizio della sessione.')
  }
}

// ---- sessions (AgendaService / SessionService / SchedulingService) ----

export function sessionDetail(db: MockDb, session: MockSession): SessionDetail {
  return {
    id: session.id,
    startDate: session.startDate,
    durationMinutes: session.durationMinutes,
    serviceId: session.serviceId,
    courseId: session.courseId,
    notes: session.notes,
    status: session.status,
    invoiceDate: session.invoiceDate,
    participants: participantsOf(db, session.id),
  }
}

export function sessionEnd(session: Pick<MockSession, 'startDate' | 'durationMinutes'>) {
  return plusMinutes(session.startDate, session.durationMinutes)
}

export type SlotConflict = 'OVERLAP' | 'UNAVAILABLE'

/**
 * First conflict of `[start, start + duration)` with PLANNED sessions (other than
 * `excludeSessionId`) or unavailability blocks; `null` when free. Half-open intervals.
 */
export function findConflict(
  db: MockDb,
  start: LocalDateTime,
  durationMinutes: number,
  excludeSessionId: Uuid | null = null,
): SlotConflict | null {
  const from = wall(start)
  const to = from + durationMinutes * MINUTE
  for (const other of db.sessions) {
    if (other.status !== 'PLANNED' || other.id === excludeSessionId) continue
    const otherStart = wall(other.startDate)
    if (otherStart < to && otherStart + other.durationMinutes * MINUTE > from) return 'OVERLAP'
  }
  for (const block of db.unavailabilities) {
    if (wall(block.startDate) < to && wall(block.endDate) > from) return 'UNAVAILABLE'
  }
  return null
}

/** `SchedulingService.checkPlannedSlot`: 409 for a PLANNED session on an occupied slot. */
export function checkPlannedSlot(db: MockDb, session: MockSession): void {
  if (session.status !== 'PLANNED') return
  const found = findConflict(db, session.startDate, session.durationMinutes, session.id)
  if (found === 'OVERLAP') throw conflict("Sovrapposizione con un'altra sessione pianificata.")
  if (found === 'UNAVAILABLE') throw conflict('Il trainer non è disponibile in questo orario.')
}

/** `SessionService.checkTransition`. */
export function checkTransition(from: SessionStatus, to: SessionStatus): void {
  if (from === to) return
  const allowed = from === 'PROVISIONAL' || from === 'PLANNED' || to === 'PLANNED'
  if (!allowed) throw badRequest(transitionError(from, to))
}

/** Packages of the session participants must be of the session service. */
export function checkPackageServices(db: MockDb, session: MockSession): void {
  for (const participant of participantsOf(db, session.id)) {
    if (participant.packageId === null) continue
    checkServiceMatch(requirePackage(db, participant.packageId), session.serviceId)
  }
}

/**
 * `SessionService.enforceCompletion`: a COMPLETED session must not carry a package expired at
 * its start, and LESSONS packages must keep enough credits. Messages name the client UUID.
 */
export function enforceCompletion(db: MockDb, session: MockSession): void {
  if (session.status !== 'COMPLETED') return
  checkPackageServices(db, session)
  const byPackage = new Map<Uuid, SessionParticipant[]>()
  for (const participant of participantsOf(db, session.id)) {
    if (participant.packageId === null) continue
    byPackage.set(participant.packageId, [
      ...(byPackage.get(participant.packageId) ?? []),
      participant,
    ])
  }
  for (const packageId of [...byPackage.keys()].sort()) {
    const group = byPackage.get(packageId) ?? []
    const clientId = group[0]?.clientId ?? ''
    const pkg = requirePackage(db, packageId)
    if (isExpired(pkg, session.startDate)) {
      throw badRequest(`Il pacchetto del partecipante ${clientId} è scaduto.`)
    }
    if (
      pkg.kind === 'LESSONS' &&
      usedCredits(db, packageId, session.id) + group.length > pkg.capacity
    ) {
      throw badRequest(`Il pacchetto del partecipante ${clientId} non ha crediti residui.`)
    }
  }
}

/** `SessionService.checkParticipantsBookable`: re-checks expiry after a move. */
export function checkParticipantsBookable(db: MockDb, session: MockSession): void {
  for (const participant of participantsOf(db, session.id)) {
    if (participant.packageId === null) continue
    if (isExpired(requirePackage(db, participant.packageId), session.startDate)) {
      throw badRequest(`Il pacchetto del partecipante ${participant.clientId} è scaduto.`)
    }
  }
}

/** `AgendaService.checkParticipantRefs`: client/package exist, package owned and not expired. */
export function checkParticipantRefs(
  db: MockDb,
  draft: { clientId?: unknown; packageId?: unknown },
  sessionStart: LocalDateTime,
): void {
  requireClient(db, draft.clientId)
  if (draft.packageId === null || draft.packageId === undefined) return
  const pkg = requirePackage(db, draft.packageId)
  if (pkg.clientId !== draft.clientId) throw badRequest('Il pacchetto non appartiene al cliente.')
  if (isExpired(pkg, sessionStart)) throw badRequest('Il pacchetto è scaduto.')
}

// ---- calendar ----

/** First day and day after the last of the DAY / WEEK (Mon–Sun) / MONTH containing `reference`. */
export function calendarRange(view: CalendarView, reference: Date): [Date, Date] {
  const day = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate())
  switch (view) {
    case 'DAY':
      return [day, addDays(day, 1)]
    case 'WEEK': {
      const monday = startOfWeekMonday(day)
      return [monday, addDays(monday, 7)]
    }
    case 'MONTH':
      return [
        new Date(day.getFullYear(), day.getMonth(), 1),
        new Date(day.getFullYear(), day.getMonth() + 1, 1),
      ]
  }
}

/**
 * `AgendaService.calendar`: non-cancelled sessions starting in the range plus unavailability
 * overlapping it, sorted by start. Session slots also carry the GAP `participants`.
 */
export function calendarSlots(db: MockDb, view: CalendarView, reference: Date): CalendarSlot[] {
  const [first, afterLast] = calendarRange(view, reference)
  const from = wall(first)
  const to = wall(afterLast)
  const slots: CalendarSlot[] = []
  for (const session of db.sessions) {
    const start = wall(session.startDate)
    if (session.status === 'CANCELLED' || start < from || start >= to) continue
    const participants = participantsOf(db, session.id)
    slots.push({
      type: 'SESSION',
      id: session.id,
      start: session.startDate,
      end: sessionEnd(session),
      allDay: false,
      status: session.status,
      serviceId: session.serviceId,
      courseId: session.courseId,
      clientIds: participants.map((p) => p.clientId),
      reason: null,
      notes: session.notes,
      participants,
    })
  }
  for (const block of db.unavailabilities) {
    if (wall(block.startDate) >= to || wall(block.endDate) <= from) continue
    slots.push({
      type: 'UNAVAILABILITY',
      id: block.id,
      start: block.startDate,
      end: block.endDate,
      allDay: block.allDay,
      status: null,
      serviceId: null,
      courseId: null,
      clientIds: [],
      reason: block.reason,
      notes: block.notes,
    })
  }
  return slots.sort((a, b) => wall(a.start) - wall(b.start))
}

// ---- client account (AccountService) ----

function entry(date: LocalDateTime, type: string, description: string, amountCents: number) {
  return { date, type, description, amountCents } satisfies HistoryEntry
}

/**
 * `AccountService.history` over the records not already in `legacyHistory`, newest first: a
 * `lesson` charge per completed single lesson (price > 0) plus `lesson_payment` when paid, and
 * `package` + `package_payment` per package.
 */
export function derivedHistory(db: MockDb, clientId: Uuid): HistoryEntry[] {
  const sessions = new Map(db.sessions.map((s) => [s.id, s]))
  const entries: HistoryEntry[] = []
  for (const participant of db.participants) {
    if (participant.clientId !== clientId || participant.packageId !== null) continue
    const session = sessions.get(participant.sessionId)
    if (session?.status !== 'COMPLETED' || session.inLegacyHistory) continue
    if (participant.priceCents === 0) continue
    entries.push(entry(session.startDate, 'lesson', 'Lezione', participant.priceCents))
    if (participant.paid) {
      entries.push(
        entry(session.startDate, 'lesson_payment', 'Pagamento lezione', -participant.priceCents),
      )
    }
  }
  for (const pkg of db.packages.filter((p) => p.clientId === clientId).sort(byPurchaseDesc)) {
    if (pkg.inLegacyHistory) {
      // Historical entries are fixed; reflect changes from the original paid state.
      if (!pkg.paid) {
        entries.push(entry(pkg.purchasedOn, 'package', 'Pacchetto da pagare', pkg.priceCents))
      }
      continue
    }
    entries.push(entry(pkg.purchasedOn, 'package', 'Acquisto pacchetto', pkg.priceCents))
    if (pkg.paid) {
      entries.push(
        entry(pkg.purchasedOn, 'package_payment', 'Pagamento pacchetto', 0 - pkg.priceCents),
      )
    }
  }
  // Stable chronological sort keeps each charge before its payment; then newest first.
  entries.sort((a, b) => wall(a.date) - wall(b.date))
  return entries.reverse()
}

/** Legacy (phase-1 seed) entries plus the derived ones, newest first. */
export function clientHistory(db: MockDb, client: MockClient): HistoryEntry[] {
  return [...client.legacyHistory, ...derivedHistory(db, client.id)].sort(
    (a, b) => wall(b.date) - wall(a.date),
  )
}

/** Balance = Σ history (positive = owed by the client). */
export function clientBalance(db: MockDb, client: MockClient): number {
  return clientHistory(db, client).reduce((sum, e) => sum + e.amountCents, 0)
}

/** `ClientDetailDto` with derived `balanceCents`/`history` (internal fields stripped). */
export function clientDetail(db: MockDb, client: MockClient): ClientDetail {
  const { legacyHistory: _legacy, ...rest } = client
  const history = clientHistory(db, client)
  const completed = new Set(db.sessions.filter((s) => s.status === 'COMPLETED').map((s) => s.id))
  const unpaid = db.participants.filter(
    (p) =>
      p.clientId === client.id &&
      completed.has(p.sessionId) &&
      p.packageId === null &&
      !p.paid &&
      p.priceCents > 0,
  )
  return {
    ...rest,
    preferredPaymentMethod: client.preferredPaymentMethod ?? 'CASH',
    revision: client.revision ?? 0,
    balanceCents: history.reduce((sum, e) => sum + e.amountCents, 0),
    unpaidLessonCount: new Set(unpaid.map((p) => p.sessionId)).size,
    history,
  }
}

export function clientSummary(db: MockDb, client: MockClient): ClientSummary {
  return {
    preferredPaymentMethod: client.preferredPaymentMethod ?? 'CASH',
    id: client.id,
    firstName: client.firstName,
    lastName: client.lastName,
    phone: client.phone,
    email: client.email,
    archived: client.archived,
    balanceCents: clientBalance(db, client),
  }
}

// ---- courses ----

export function activeEnrollments(db: MockDb, courseId: Uuid): MockCourseParticipant[] {
  return db.courseParticipants
    .filter((p) => p.courseId === courseId && p.active)
    .sort((a, b) => wall(a.joinedOn) - wall(b.joinedOn))
}
