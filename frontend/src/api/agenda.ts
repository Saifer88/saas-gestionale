import { apiFetch } from './http'
import type {
  CalendarSlot,
  CalendarView,
  FreeSlot,
  LocalDate,
  RescheduleDraft,
  SessionDetail,
  SessionDraft,
  SessionListFilter,
  SessionParticipant,
  SessionParticipantDraft,
  Unavailability,
  UnavailabilityDraft,
  Uuid,
} from './types'

export const agendaKeys = {
  all: ['agenda'] as const,
  calendars: () => [...agendaKeys.all, 'calendar'] as const,
  calendar: (view: CalendarView, reference: LocalDate) =>
    [...agendaKeys.calendars(), view, reference] as const,
  freeSlots: (date: LocalDate, durationMinutes: number) =>
    [...agendaKeys.all, 'free-slots', date, durationMinutes] as const,
  sessionLists: () => [...agendaKeys.all, 'sessions'] as const,
  sessionList: (filter: SessionListFilter) => [...agendaKeys.sessionLists(), filter] as const,
  sessions: () => [...agendaKeys.all, 'session'] as const,
  session: (id: Uuid) => [...agendaKeys.sessions(), id] as const,
  unavailability: (id: Uuid) => [...agendaKeys.all, 'unavailability', id] as const,
}

const sessionPath = (id: Uuid) => `/agenda/sessions/${encodeURIComponent(id)}`
const participantPath = (id: Uuid, participantId: Uuid) =>
  `${sessionPath(id)}/participants/${encodeURIComponent(participantId)}`
const unavailabilityPath = (id: Uuid) => `/agenda/unavailabilities/${encodeURIComponent(id)}`

/**
 * `GET /api/agenda?view=&reference=` — non-cancelled sessions starting in the day/week
 * (Mon–Sun)/month containing `reference`, plus overlapping unavailability, sorted by start.
 */
export function getCalendar(
  view: CalendarView,
  reference: LocalDate,
  signal?: AbortSignal,
): Promise<CalendarSlot[]> {
  return apiFetch<CalendarSlot[]>('/agenda', { query: { view, reference }, signal })
}

/** `GET /api/agenda/free-slots?date=&durationMinutes=` (30-min steps, PLANNED blocks only). */
export function getFreeSlots(
  date: LocalDate,
  durationMinutes: number,
  signal?: AbortSignal,
): Promise<FreeSlot[]> {
  return apiFetch<FreeSlot[]>('/agenda/free-slots', {
    query: { date, durationMinutes },
    signal,
  })
}

/** `GET /api/agenda/sessions?clientId=&packageId=&courseId=&from=&to=&status=`, newest first. */
export function listSessions(
  filter: SessionListFilter = {},
  signal?: AbortSignal,
): Promise<SessionDetail[]> {
  return apiFetch<SessionDetail[]>('/agenda/sessions', { query: { ...filter }, signal })
}

/** `GET /api/agenda/sessions/{id}`. */
export function getSession(id: Uuid, signal?: AbortSignal): Promise<SessionDetail> {
  return apiFetch<SessionDetail>(sessionPath(id), { signal })
}

/** `POST /api/agenda/sessions` → 201 (400 rules, 409 PLANNED overlap/unavailable). */
export function createSession(draft: SessionDraft): Promise<SessionDetail> {
  return apiFetch<SessionDetail>('/agenda/sessions', { method: 'POST', body: draft })
}

export function createSessionBatch(sessions: SessionDraft[]): Promise<SessionDetail[]> {
  return apiFetch<SessionDetail[]>('/agenda/sessions/batch', {
    method: 'POST',
    body: { sessions },
  })
}

/** `PUT /api/agenda/sessions/{id}`. */
export function updateSession(id: Uuid, draft: SessionDraft): Promise<SessionDetail> {
  return apiFetch<SessionDetail>(sessionPath(id), { method: 'PUT', body: draft })
}

/** `DELETE /api/agenda/sessions/{id}` → 204 (physical, participants included). */
export function deleteSession(id: Uuid): Promise<void> {
  return apiFetch<undefined>(sessionPath(id), { method: 'DELETE' })
}

/** Complete the session and optionally set the paid flag for direct participants only. */
export function completeSession(id: Uuid, paid?: boolean): Promise<SessionDetail> {
  return apiFetch<SessionDetail>(`${sessionPath(id)}/complete`, { method: 'POST', query: { paid } })
}

/** `POST /api/agenda/sessions/{id}/reschedule` (PLANNED/PROVISIONAL only). */
export function rescheduleSession(id: Uuid, draft: RescheduleDraft): Promise<SessionDetail> {
  return apiFetch<SessionDetail>(`${sessionPath(id)}/reschedule`, { method: 'POST', body: draft })
}

/** `POST /api/agenda/sessions/{id}/participants` → 201. */
export function addParticipant(
  id: Uuid,
  draft: SessionParticipantDraft,
): Promise<SessionParticipant> {
  return apiFetch<SessionParticipant>(`${sessionPath(id)}/participants`, {
    method: 'POST',
    body: draft,
  })
}

/** `PUT /api/agenda/sessions/{id}/participants/{participantId}`. */
export function updateParticipant(
  id: Uuid,
  participantId: Uuid,
  draft: SessionParticipantDraft,
): Promise<SessionParticipant> {
  return apiFetch<SessionParticipant>(participantPath(id, participantId), {
    method: 'PUT',
    body: draft,
  })
}

/** `DELETE /api/agenda/sessions/{id}/participants/{participantId}` → 204. */
export function removeParticipant(id: Uuid, participantId: Uuid): Promise<void> {
  return apiFetch<undefined>(participantPath(id, participantId), { method: 'DELETE' })
}

/** `GET /api/agenda/unavailabilities/{id}`. */
export function getUnavailability(id: Uuid, signal?: AbortSignal): Promise<Unavailability> {
  return apiFetch<Unavailability>(unavailabilityPath(id), { signal })
}

/** `POST /api/agenda/unavailabilities` → 201 (400 when the end is not after the start). */
export function createUnavailability(draft: UnavailabilityDraft): Promise<Unavailability> {
  return apiFetch<Unavailability>('/agenda/unavailabilities', { method: 'POST', body: draft })
}

/** `PUT /api/agenda/unavailabilities/{id}`. */
export function updateUnavailability(
  id: Uuid,
  draft: UnavailabilityDraft,
): Promise<Unavailability> {
  return apiFetch<Unavailability>(unavailabilityPath(id), { method: 'PUT', body: draft })
}

/** `DELETE /api/agenda/unavailabilities/{id}` → 204. */
export function deleteUnavailability(id: Uuid): Promise<void> {
  return apiFetch<undefined>(unavailabilityPath(id), { method: 'DELETE' })
}
