import { apiFetch } from './http'
import type {
  CourseDetail,
  CourseDraft,
  CourseEnrollmentDraft,
  CourseOccurrences,
  CourseParticipant,
  CourseSummary,
  OccurrenceGenerationDraft,
  Uuid,
} from './types'

export const courseKeys = {
  all: ['courses'] as const,
  lists: () => [...courseKeys.all, 'list'] as const,
  list: (includeInactive: boolean) => [...courseKeys.lists(), { includeInactive }] as const,
  detail: (id: Uuid) => [...courseKeys.all, 'detail', id] as const,
}

const coursePath = (id: Uuid) => `/courses/${encodeURIComponent(id)}`

/** `GET /api/courses?includeInactive=` — by weekday and start time. */
export function listCourses(
  includeInactive = false,
  signal?: AbortSignal,
): Promise<CourseSummary[]> {
  return apiFetch<CourseSummary[]>('/courses', { query: { includeInactive }, signal })
}

/** `GET /api/courses/{id}` — the template with its active enrollments. */
export function getCourse(id: Uuid, signal?: AbortSignal): Promise<CourseDetail> {
  return apiFetch<CourseDetail>(coursePath(id), { signal })
}

/** `POST /api/courses` → 201. */
export function createCourse(draft: CourseDraft): Promise<CourseDetail> {
  return apiFetch<CourseDetail>('/courses', { method: 'POST', body: draft })
}

/** `PUT /api/courses/{id}` (400 capacity below enrollments / service mismatch). */
export function updateCourse(id: Uuid, draft: CourseDraft): Promise<CourseDetail> {
  return apiFetch<CourseDetail>(coursePath(id), { method: 'PUT', body: draft })
}

/** `DELETE /api/courses/{id}` → 204: deactivates and cancels future PLANNED occurrences. */
export function deactivateCourse(id: Uuid): Promise<void> {
  return apiFetch<undefined>(coursePath(id), { method: 'DELETE' })
}

/** `POST /api/courses/{id}/restore` → 204. */
export function restoreCourse(id: Uuid): Promise<void> {
  return apiFetch<undefined>(`${coursePath(id)}/restore`, { method: 'POST' })
}

/** `POST /api/courses/{id}/occurrences` `{from, to}` (inclusive, ≤ 26 weeks). */
export function generateOccurrences(
  id: Uuid,
  draft: OccurrenceGenerationDraft,
): Promise<CourseOccurrences> {
  return apiFetch<CourseOccurrences>(`${coursePath(id)}/occurrences`, {
    method: 'POST',
    body: draft,
  })
}

/** `POST /api/courses/{id}/participants` → 201 (409 already enrolled, 400 full/mismatch). */
export function enrollClient(id: Uuid, draft: CourseEnrollmentDraft): Promise<CourseParticipant> {
  return apiFetch<CourseParticipant>(`${coursePath(id)}/participants`, {
    method: 'POST',
    body: draft,
  })
}

/** `DELETE /api/courses/{id}/participants/{participantId}` → 204 (soft). */
export function unenrollClient(id: Uuid, participantId: Uuid): Promise<void> {
  return apiFetch<undefined>(`${coursePath(id)}/participants/${encodeURIComponent(participantId)}`, {
    method: 'DELETE',
  })
}
