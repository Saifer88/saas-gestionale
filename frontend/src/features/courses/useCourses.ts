import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { agendaKeys, listSessions } from '@/api/agenda'
import {
  courseKeys,
  createCourse,
  deactivateCourse,
  enrollClient,
  generateOccurrences,
  getCourse,
  listCourses,
  restoreCourse,
  unenrollClient,
  updateCourse,
} from '@/api/courses'
import { invalidateBusinessData } from '@/api/invalidate'
import type {
  CourseDraft,
  CourseEnrollmentDraft,
  OccurrenceGenerationDraft,
  Uuid,
} from '@/api/types'
import { fullName } from '@/features/clients/domain/search'
import { useAllClients } from '@/features/clients/useClients'
import { usePackages } from '@/features/packages/usePackages'
import { useServices } from '@/features/services/useServices'

/** Search param of the editor: `?corso=new` (list) or `?corso=edit` (detail). */
export const COURSE_PARAM = 'corso'
/** Enrollment sheet on the detail: `?iscrizione=new`. */
export const ENROLL_PARAM = 'iscrizione'
/** Occurrence generation sheet on the detail: `?genera=1`. */
export const GENERATE_PARAM = 'genera'
/** List filter "Mostra disattivati": `?inattivi=1`. */
export const INACTIVE_PARAM = 'inattivi'

export function useCourses(includeInactive: boolean) {
  return useQuery({
    queryKey: courseKeys.list(includeInactive),
    queryFn: ({ signal }) => listCourses(includeInactive, signal),
  })
}

function detailQuery(id: Uuid) {
  return {
    queryKey: courseKeys.detail(id),
    queryFn: ({ signal }: { signal: AbortSignal }) => getCourse(id, signal),
  }
}

export function useCourse(id: Uuid | undefined) {
  return useQuery({ ...detailQuery(id ?? ''), enabled: !!id })
}

/**
 * Active enrollments per course for the list ("2/8 iscritti"). `CourseSummaryDto` has no count:
 * one detail request per course (few courses; the detail cache is shared with the detail page).
 */
export function useEnrollmentCounts(ids: readonly Uuid[]): Map<Uuid, number> {
  const results = useQueries({ queries: ids.map((id) => detailQuery(id)) })
  const counts = new Map<Uuid, number>()
  results.forEach((result, index) => {
    const id = ids[index]
    if (id && result.data) counts.set(id, result.data.participants.length)
  })
  return counts
}

/** GAP `GET /api/agenda/sessions?courseId=&from=`: the course lessons from `from` on. */
export function useCourseSessions(courseId: Uuid | undefined, from: string) {
  const filter = { courseId: courseId ?? '', from }
  return useQuery({
    queryKey: agendaKeys.sessionList(filter),
    queryFn: ({ signal }) => listSessions(filter, signal),
    enabled: !!courseId,
  })
}

/** Writes change the agenda, the package counters and the client data: refresh them all. */
function useRefresh() {
  const queryClient = useQueryClient()
  return () => {
    void invalidateBusinessData(queryClient)
  }
}

export function useCreateCourse() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (draft: CourseDraft) => createCourse(draft),
    onSuccess: refresh,
  })
}

export function useUpdateCourse() {
  const queryClient = useQueryClient()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, draft }: { id: Uuid; draft: CourseDraft }) => updateCourse(id, draft),
    onSuccess: (course) => {
      queryClient.setQueryData(courseKeys.detail(course.id), course)
      refresh()
    },
  })
}

/** `DELETE /api/courses/{id}`: deactivates and cancels the future PLANNED lessons. */
export function useDeactivateCourse() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: (id: Uuid) => deactivateCourse(id), onSuccess: refresh })
}

export function useRestoreCourse() {
  const refresh = useRefresh()
  return useMutation({ mutationFn: (id: Uuid) => restoreCourse(id), onSuccess: refresh })
}

export function useGenerateOccurrences() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, draft }: { id: Uuid; draft: OccurrenceGenerationDraft }) =>
      generateOccurrences(id, draft),
    onSuccess: refresh,
  })
}

export function useEnrollClient() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, draft }: { id: Uuid; draft: CourseEnrollmentDraft }) =>
      enrollClient(id, draft),
    onSuccess: refresh,
  })
}

export function useUnenrollClient() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, participantId }: { id: Uuid; participantId: Uuid }) =>
      unenrollClient(id, participantId),
    onSuccess: refresh,
  })
}

/**
 * Names for course rows and details (courses and enrollments carry ids only): services, clients
 * and packages are derived, never copied.
 */
export function useCourseLookups() {
  const { t } = useTranslation('courses')
  const services = useServices()
  const clients = useAllClients()
  const packages = usePackages()
  const serviceMap = useMemo(
    () => new Map((services.data ?? []).map((service) => [service.id, service])),
    [services.data],
  )
  const clientMap = useMemo(
    () => new Map((clients.data ?? []).map((client) => [client.id, client])),
    [clients.data],
  )
  const packageMap = useMemo(
    () => new Map((packages.data ?? []).map((pkg) => [pkg.id, pkg])),
    [packages.data],
  )
  return {
    services,
    clients,
    packages,
    serviceName: (id: Uuid | null) => {
      if (!id) return t('noService')
      const service = serviceMap.get(id)
      if (!service) return t('unknownService')
      return service.archived ? t('archivedService', { name: service.name }) : service.name
    },
    clientName: (id: Uuid) => {
      const client = clientMap.get(id)
      return client ? fullName(client) : t('unknownClient')
    },
    pkg: (id: Uuid | null) => (id ? packageMap.get(id) : undefined),
  }
}

/** "Mostra disattivati" in the URL (`?inattivi=1`): survives reload and list → detail → back. */
export function useCourseFilters() {
  const [params, setParams] = useSearchParams()
  const includeInactive = params.get(INACTIVE_PARAM) === '1'
  return {
    includeInactive,
    setIncludeInactive: (show: boolean) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (show) next.set(INACTIVE_PARAM, '1')
          else next.delete(INACTIVE_PARAM)
          return next
        },
        { replace: true },
      )
    },
  }
}

/** `?inattivi=1` to carry over to list/detail links. */
export function useCourseFilterSearch(): string {
  const [params] = useSearchParams()
  return params.get(INACTIVE_PARAM) === '1' ? `?${INACTIVE_PARAM}=1` : ''
}
