import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import {
  agendaKeys,
  completeSession,
  createSession,
  createSessionBatch,
  createUnavailability,
  deleteSession,
  deleteUnavailability,
  getCalendar,
  getSession,
  getUnavailability,
  rescheduleSession,
  updateParticipant,
  updateSession,
  updateUnavailability,
} from '@/api/agenda'
import { courseKeys, listCourses } from '@/api/courses'
import { isApiRequestError, NetworkError } from '@/api/http'
import { invalidateBusinessData } from '@/api/invalidate'
import type {
  CalendarSlot,
  LocalDateTime,
  RescheduleDraft,
  SessionDetail,
  SessionDraft,
  SessionParticipant,
  SessionParticipantDraft,
  SessionStatus,
  UnavailabilityDraft,
  Uuid,
} from '@/api/types'
import { fullName } from '@/features/clients/domain/search'
import { useAllClients } from '@/features/clients/useClients'
import { availableLessons, packagePayment, remaining } from '@/features/packages/domain/status'
import { usablePackageServiceIds } from '@/features/packages/domain/status'
import { usePackages } from '@/features/packages/usePackages'
import { useServices } from '@/features/services/useServices'
import { parseLocalDate, toLocalDate } from '@/lib/dates'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { completionProblem, withClientNames } from './domain/completion'
import { calendarQueryOf, isAgendaPeriod, type AgendaPeriod } from './domain/period'
import { AGENDA_FILTER_STATUSES } from './domain/status'
import { AgendaFeedback, useBriefFeedback } from './feedback'

// ---- URL state ----

export const PERIOD_PARAM = 'vista'
export const DATE_PARAM = 'data'
export const STATUS_PARAM = 'stato'
export const QUERY_PARAM = 'q'
/** Detail sheet `?sessione=<id>`. */
export const SESSION_PARAM = 'sessione'
/** Session editor `?appuntamento=new|<id>` (+ `inizio=YYYY-MM-DDTHH:mm`), FEAT-004. */
export const APPOINTMENT_PARAM = 'appuntamento'
export const START_PARAM = 'inizio'
/** Prefilled client of a new appointment `?appuntamento=new&cliente=<id>`. */
export const CLIENT_PARAM = 'cliente'
export const PREVIOUS_SERVICE_PARAM = 'servizioPrecedente'
/** Reschedule sheet `?sposta=<id>`, FEAT-004. */
export const MOVE_PARAM = 'sposta'
/** Unavailability editor `?indisponibilita=new|<id>`. */
export const UNAVAILABILITY_PARAM = 'indisponibilita'

function isFilterStatus(value: string | null): value is SessionStatus {
  return value !== null && (AGENDA_FILTER_STATUSES as readonly string[]).includes(value)
}

/**
 * Agenda state in the URL: `vista` (default Giorno below lg, Settimana from lg), `data`
 * (default today), `stato`, `q`. Changes replace the entry, so back leaves the Agenda.
 */
export function useAgendaParams() {
  const [params, setParams] = useSearchParams()
  const isDesktop = useIsDesktop()
  const rawPeriod = params.get(PERIOD_PARAM)
  const period: AgendaPeriod = isAgendaPeriod(rawPeriod)
    ? rawPeriod
    : isDesktop
      ? 'settimana'
      : 'giorno'
  const rawDate = params.get(DATE_PARAM)
  const parsed = rawDate ? parseLocalDate(rawDate) : null
  const dateKey = parsed ? toLocalDate(parsed) : toLocalDate(new Date())
  const date = useMemo(() => parseLocalDate(dateKey) ?? new Date(), [dateKey])
  const rawStatus = params.get(STATUS_PARAM)
  const status = isFilterStatus(rawStatus) ? rawStatus : null
  const query = params.get(QUERY_PARAM) ?? ''

  const update = (change: (next: URLSearchParams) => void) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        change(next)
        return next
      },
      { replace: true },
    )
  }
  return {
    period,
    date,
    dateKey,
    sessionId: params.get(SESSION_PARAM),
    appointment: params.get(APPOINTMENT_PARAM),
    status,
    query,
    setPeriod: (next: AgendaPeriod) => {
      update((p) => p.set(PERIOD_PARAM, next))
    },
    setDate: (next: Date) => {
      update((p) => p.set(DATE_PARAM, toLocalDate(next)))
    },
    closeBatch: () => {
      update((p) => {
        for (const key of [APPOINTMENT_PARAM, START_PARAM, CLIENT_PARAM, PREVIOUS_SERVICE_PARAM]) {
          p.delete(key)
        }
      })
    },
    /** Switches to Giorno on `day` (month grid, "+N"). */
    showDay: (day: Date, closeSheets = false) => {
      update((p) => {
        p.set(PERIOD_PARAM, 'giorno')
        p.set(DATE_PARAM, toLocalDate(day))
        if (closeSheets) {
          for (const key of [SESSION_PARAM, MOVE_PARAM, APPOINTMENT_PARAM, START_PARAM, CLIENT_PARAM, PREVIOUS_SERVICE_PARAM, UNAVAILABILITY_PARAM]) p.delete(key)
        }
      })
    },
    setStatus: (next: SessionStatus | null) => {
      update((p) => {
        if (next) p.set(STATUS_PARAM, next)
        else p.delete(STATUS_PARAM)
      })
    },
    setQuery: (next: string) => {
      update((p) => {
        if (next) p.set(QUERY_PARAM, next)
        else p.delete(QUERY_PARAM)
      })
    },
  }
}

/** Opens a sheet param (pushes an entry like `useSearchParamSheet.open`). */
export function useOpenAgendaSheet() {
  const [, setParams] = useSearchParams()
  return (name: string, value: string, extra: Record<string, string> = {}) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set(name, value)
        for (const [key, val] of Object.entries(extra)) next.set(key, val)
        return next
      },
      { state: { sheet: name } },
    )
  }
}

// ---- queries ----

/** `GET /api/agenda?view=&reference=` for the period (day/week share the week). */
export function useCalendar(period: AgendaPeriod, date: Date) {
  const { view, reference, range } = calendarQueryOf(period, date)
  const query = useQuery({
    queryKey: agendaKeys.calendar(view, reference),
    queryFn: ({ signal }) => getCalendar(view, reference, signal),
    placeholderData: keepPreviousData,
  })
  return { ...query, range }
}

/** The week calendar query of `day` (shared with the Agenda views' cache). */
export function weekCalendarQuery(day: Date) {
  const { view, reference } = calendarQueryOf('settimana', day)
  return {
    queryKey: agendaKeys.calendar(view, reference),
    queryFn: ({ signal }: { signal: AbortSignal }) => getCalendar(view, reference, signal),
  }
}

/**
 * Busy time for the editor (quick hours, live overlaps, drag targets): the slots of the weeks
 * containing `days`, merged and de-duplicated (an unavailability can span two weeks).
 */
export function useBusySlots(days: readonly Date[], enabled = true) {
  const references = [
    ...new Set(days.map((day) => calendarQueryOf('settimana', day).reference)),
  ].sort()
  const results = useQueries({
    queries: references.map((reference) => ({
      ...weekCalendarQuery(parseLocalDate(reference) ?? new Date()),
      enabled,
    })),
  })
  const seen = new Set<string>()
  const slots: CalendarSlot[] = []
  for (const result of results) {
    for (const slot of result.data ?? []) {
      if (seen.has(slot.id)) continue
      seen.add(slot.id)
      slots.push(slot)
    }
  }
  return { slots, isPending: results.some((result) => result.isPending), queries: results }
}

/** Loads (or reads from the cache) the weeks containing `days` and returns their slots. */
export async function fetchBusySlots(
  queryClient: QueryClient,
  days: readonly Date[],
): Promise<CalendarSlot[]> {
  const weeks = await Promise.all(
    [...new Set(days.map((day) => calendarQueryOf('settimana', day).reference))].map((reference) =>
      queryClient.query(weekCalendarQuery(parseLocalDate(reference) ?? new Date())),
    ),
  )
  const seen = new Set<string>()
  return weeks.flat().filter((slot) => {
    if (seen.has(slot.id)) return false
    seen.add(slot.id)
    return true
  })
}

/**
 * `GET /api/agenda/sessions/{id}`. `enabled: false` while the sheet closes keeps the data on
 * screen without refetching (a deleted session would 404 during the exit animation).
 */
export function useSessionDetail(id: Uuid | null, enabled = true) {
  return useQuery({
    queryKey: agendaKeys.session(id ?? ''),
    queryFn: ({ signal }) => getSession(id ?? '', signal),
    enabled: !!id && enabled,
  })
}

export function useUnavailability(id: Uuid | null, enabled = true) {
  return useQuery({
    queryKey: agendaKeys.unavailability(id ?? ''),
    queryFn: ({ signal }) => getUnavailability(id ?? '', signal),
    enabled: !!id && enabled,
  })
}

/** Names for slots (ids only on the wire): clients, services, courses; plus the packages. */
export function useAgendaLookups() {
  const { t } = useTranslation('agenda')
  const clients = useAllClients()
  const services = useServices()
  const courses = useQuery({
    queryKey: courseKeys.list(true),
    queryFn: ({ signal }) => listCourses(true, signal),
  })
  const packages = usePackages()
  return useMemo(() => {
    const clientMap = new Map((clients.data ?? []).map((c) => [c.id, c]))
    const serviceMap = new Map((services.data ?? []).map((s) => [s.id, s]))
    const courseMap = new Map((courses.data ?? []).map((c) => [c.id, c]))
    const packageMap = new Map((packages.data ?? []).map((p) => [p.id, p]))
    const usableServiceIds = usablePackageServiceIds(packages.data ?? [])
    const agendaServiceName = (id: Uuid | null) => {
      const service = id ? serviceMap.get(id) : undefined
      return service && (!service.importedPackagesOnly || usableServiceIds.has(service.id))
        ? service.name
        : ''
    }
    const clientName = (id: Uuid) => {
      const client = clientMap.get(id)
      return client ? fullName(client) : t('card.unknownClient')
    }
    return {
      packages: packages.data ?? [],
      packagesReady: packages.isSuccess,
      packagesFailed: packages.isError,
      retryPackages: packages.refetch,
      packageBalance: (id: Uuid) => {
        const pkg = packageMap.get(id)
        if (!pkg) {
          return { text: t('card.package'), payment: '', compact: t('card.package'), quantity: '', paid: null, pkg: null }
        }
        const left = remaining(pkg)
        const quantity = left === null ? t('card.timeShort') : `${left}/${pkg.capacity}`
        return {
          text: availableLessons(pkg),
          payment: packagePayment(pkg),
          compact: `${quantity} · ${t(pkg.paid ? 'card.paidLabel' : 'card.unpaidLabel')}`,
          /** "6/10" (or "A tempo"): what the card shows. */
          quantity,
          paid: pkg.paid,
          pkg,
        }
      },
      packageLabel: (id: Uuid) => {
        const pkg = packageMap.get(id)
        if (!pkg) return t('card.package')
        const kind =
          pkg.kind === 'TIME'
            ? t('card.timePackage')
            : t('card.lessonPackage', { count: pkg.capacity })
        return [kind, agendaServiceName(pkg.serviceId), pkg.kind === 'LESSONS' && availableLessons(pkg), packagePayment(pkg)].filter(Boolean).join(' · ')
      },
      client: (id: Uuid) => clientMap.get(id),
      clientName,
      /** For UUID → name in server messages (`undefined` when unknown). */
      knownClientName: (id: Uuid) => {
        const client = clientMap.get(id)
        return client ? fullName(client) : undefined
      },
      serviceName: (id: Uuid | null) => (id ? (serviceMap.get(id)?.name ?? '') : ''),
      agendaServiceName,
      courseName: (id: Uuid | null) => (id ? (courseMap.get(id)?.name ?? '') : ''),
    }
  }, [
    clients.data,
    services.data,
    courses.data,
    packages.data,
    packages.isSuccess,
    packages.isError,
    packages.refetch,
    t,
  ])
}

export type AgendaLookups = ReturnType<typeof useAgendaLookups>

export interface SlotPerson {
  clientId: Uuid
  name: string
  /** `null` when the backend sends client ids only (GAP fallback). */
  participant: SessionParticipant | null
}

/**
 * The people of a session slot, sorted by name, one per client (Swift `CalendarSessionRow`).
 * Without the GAP `participants`, names come from `clientIds` (no price/paid/package).
 */
export function slotPeople(slot: CalendarSlot, lookups: AgendaLookups): SlotPerson[] {
  const seen = new Set<Uuid>()
  const people: SlotPerson[] = slot.participants
    ? slot.participants.map((p) => ({
        clientId: p.clientId,
        name: lookups.clientName(p.clientId),
        participant: p,
      }))
    : slot.clientIds.map((id) => ({
        clientId: id,
        name: lookups.clientName(id),
        participant: null,
      }))
  return people
    .sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }))
    .filter((person) => {
      if (seen.has(person.clientId)) return false
      seen.add(person.clientId)
      return true
    })
}

// ---- errors ----

/** A failed completion pre-check: no request was sent. */
export class PrecheckError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PrecheckError'
  }
}

/** User-facing message of an Agenda write error (backend message with names for UUIDs). */
export function useAgendaErrorMessage() {
  const { t } = useTranslation('common')
  const lookups = useAgendaLookups()
  return (error: unknown): string => {
    if (error instanceof PrecheckError) return error.message
    if (isApiRequestError(error) && error.message) {
      return withClientNames(error.message, lookups.knownClientName)
    }
    if (error instanceof NetworkError) return t('errors.network')
    return t('errors.generic')
  }
}

// ---- writes ----

/** Every field of the session as a draft (`participants` omitted: the backend keeps them). */
export function sessionDraftOf(detail: SessionDetail, status: SessionStatus) {
  return {
    startDate: detail.startDate,
    durationMinutes: detail.durationMinutes,
    serviceId: detail.serviceId,
    courseId: detail.courseId,
    notes: detail.notes,
    status,
    invoiceDate: detail.invoiceDate,
  }
}

export function participantDraftOf(p: SessionParticipant): SessionParticipantDraft {
  return {
    clientId: p.clientId,
    priceCents: p.priceCents,
    packageId: p.packageId,
    paymentMethod: p.paymentMethod,
    paid: p.paid,
    black: p.black,
  }
}

export type SessionAction =
  | {
      type: 'complete'
      id: Uuid
      start: LocalDateTime
      /** From the slot (GAP) or the detail; fetched when absent. */
      participants?: SessionParticipant[]
      /** When specified, only direct payments are changed together with completion. */
      paid?: boolean
    }
  | { type: 'status'; id: Uuid; status: SessionStatus }
  | { type: 'paid'; id: Uuid; participant: SessionParticipant }
  | { type: 'delete'; id: Uuid }

function freshSession(queryClient: QueryClient, id: Uuid) {
  return queryClient.query({
    queryKey: agendaKeys.session(id),
    queryFn: ({ signal }) => getSession(id, signal),
    staleTime: 0,
  })
}

/**
 * Quick actions on a session (card buttons, context menu, detail sheet). One mutation per
 * caller: `pending` is the running action (buttons disabled, spinner), kept until the derived
 * data (credits, balances, agenda) has been refetched. Errors go to `onError` (default: toast).
 */
export function useSessionActions(options: { onError?: (message: string) => void } = {}) {
  const { t } = useTranslation('agenda')
  const [success, setSuccess] = useBriefFeedback<{ action: SessionAction; before?: number }>()
  const agendaFeedback = useContext(AgendaFeedback)
  const keepCompleted = agendaFeedback?.keepCompleted
  const queryClient = useQueryClient()
  const lookups = useAgendaLookups()
  const message = useAgendaErrorMessage()
  const mutation = useMutation({
    mutationFn: async (action: SessionAction): Promise<number | undefined> => {
      switch (action.type) {
        case 'complete': {
          const participants =
            action.participants ?? (await freshSession(queryClient, action.id)).participants
          const problem = completionProblem(
            participants,
            lookups.packages,
            action.start,
            lookups.clientName,
          )
          if (problem) throw new PrecheckError(problem)
          const pkg = participants.length === 1 && lookups.packages.find((p) => p.id === participants[0]?.packageId)
          const before = pkg && lookups.packagesReady ? remaining(pkg) ?? undefined : undefined
          await completeSession(action.id, action.paid)
          return before
        }
        case 'status': {
          const detail = await freshSession(queryClient, action.id)
          const updated = await updateSession(action.id, sessionDraftOf(detail, action.status))
          if (detail.status === 'PROVISIONAL' && updated.status === 'PLANNED') {
            agendaFeedback?.onConfirmed?.(updated)
          }
          return
        }
        case 'paid':
          await updateParticipant(action.id, action.participant.id, {
            ...participantDraftOf(action.participant),
            paid: !action.participant.paid,
          })
          return
        case 'delete':
          await deleteSession(action.id)
          return
      }
    },
    onSuccess: async (before, action) => {
      if (action.type === 'complete') keepCompleted?.(action.id)
      await invalidateBusinessData(queryClient)
      if (action.type === 'complete' || action.type === 'paid') setSuccess({ action, before })
    },
    onMutate: () => setSuccess(null),
    onError: (error) => {
      // A partial write (e.g. one of several participants) still changed data.
      void invalidateBusinessData(queryClient)
      const text = message(error)
      if (options.onError) options.onError(text)
      else toast.error(text)
    },
  })
  let feedback = ''
  const action = success?.action
  if (action?.type === 'complete') {
    const packageId = action.participants?.length === 1 && action.participants[0]?.packageId
    const pkg = lookups.packagesReady && lookups.packages.find((p) => p.id === packageId)
    const after = pkg ? remaining(pkg) : null
    feedback = success?.before !== undefined && after !== null && after < success.before
      ? t('completion.creditChange', { before: success.before, count: after })
      : t('completion.done')
  } else if (action?.type === 'paid') {
    feedback = t(action.participant.paid ? 'completion.unpaid' : 'completion.paid', {
      name: lookups.clientName(action.participant.clientId),
    })
  }
  return {
    feedback,
    run: (action: SessionAction) =>
      mutation.mutateAsync(action).then(
        () => true,
        () => false,
      ),
    pending: mutation.isPending ? mutation.variables : undefined,
    isPending: mutation.isPending,
  }
}

/** `POST /api/agenda/sessions` (new) or `PUT /api/agenda/sessions/{id}` (edit). */
export function useSaveSession() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, draft }: { id: Uuid | null; draft: SessionDraft }) =>
      id ? updateSession(id, draft) : createSession(draft),
    onSuccess: (session) => {
      queryClient.setQueryData(agendaKeys.session(session.id), session)
      return invalidateBusinessData(queryClient)
    },
  })
}

export function useSaveSessionBatch() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createSessionBatch,
    onSuccess: (sessions) => {
      for (const session of sessions) {
        queryClient.setQueryData(agendaKeys.session(session.id), session)
      }
      return invalidateBusinessData(queryClient)
    },
  })
}

/** `POST /api/agenda/sessions/{id}/reschedule` (sheet and desktop drag). */
export function useRescheduleSession() {
  const queryClient = useQueryClient()
  const feedback = useContext(AgendaFeedback)
  return useMutation({
    mutationFn: ({ id, draft }: { id: Uuid; draft: RescheduleDraft; previousStart: string }) =>
      rescheduleSession(id, draft),
    onSuccess: async (session, { previousStart }) => {
      queryClient.setQueryData(agendaKeys.session(session.id), session)
      await invalidateBusinessData(queryClient)
      feedback?.onMoved(session, previousStart)
    },
  })
}

/** `POST`/`PUT /api/agenda/unavailabilities[/{id}]`. */
export function useSaveUnavailability() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, draft }: { id: Uuid | null; draft: UnavailabilityDraft }) =>
      id ? updateUnavailability(id, draft) : createUnavailability(draft),
    onSuccess: () => invalidateBusinessData(queryClient),
  })
}

export function useDeleteUnavailability() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: Uuid) => deleteUnavailability(id),
    onSuccess: () => invalidateBusinessData(queryClient),
  })
}
