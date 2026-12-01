import { useQuery } from '@tanstack/react-query'
import { addMinutes } from 'date-fns'
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router'
import { agendaKeys, listSessions } from '@/api/agenda'
import { NetworkError } from '@/api/http'
import type { SessionDetail, SessionListFilter, SessionStatus, Uuid } from '@/api/types'
import { EmptyState } from '@/components/app/EmptyState'
import { ListSkeleton } from '@/components/app/ListSkeleton'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { conflictIds, type ConflictCandidate } from '@/features/agenda/domain/conflicts'
import {
  isSessionStatus,
  SESSION_STATUSES,
  sessionStatusLabel,
} from '@/features/agenda/domain/status'
import { useAgendaLookups, type AgendaLookups } from '@/features/agenda/useAgenda'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { formatDay, formatLocalDateTime, formatTime, parseLocalDateTime } from '@/lib/dates'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { fullName } from './domain/search'
import { NativeSelect } from './form'
import { useClient } from './useClients'

const STATUS_PARAM = 'stato'

/** Swift `SessionStatusLabel` colours, as a dot next to a neutral label (contrast-safe). */
const statusDot: Record<SessionStatus, string> = {
  PROVISIONAL: 'bg-warning',
  PLANNED: 'bg-info',
  COMPLETED: 'bg-success',
  CANCELLED: 'bg-muted-foreground/50',
  NO_SHOW: 'bg-destructive',
}

function endOf(session: SessionDetail): string {
  const start = parseLocalDateTime(session.startDate)
  return start ? formatLocalDateTime(addMinutes(start, session.durationMinutes)) : session.startDate
}

function candidate(session: SessionDetail): ConflictCandidate {
  return { id: session.id, start: session.startDate, end: endOf(session), status: session.status }
}

/** GAP `GET /api/agenda/sessions?clientId=`: every session of the client, newest first. */
function useClientSessions(clientId: Uuid) {
  const filter: SessionListFilter = { clientId }
  return useQuery({
    queryKey: agendaKeys.sessionList(filter),
    queryFn: ({ signal }) => listSessions(filter, signal),
  })
}

/**
 * Swift computes the badge against every session (`BusinessDates.conflicts`), not only the
 * client's: the studio sessions between the client's first and last day (one bounded query).
 */
function useConflicts(sessions: readonly SessionDetail[] | undefined): Set<Uuid> {
  const relevant = useMemo(
    () => (sessions ?? []).filter((s) => s.status === 'PLANNED' || s.status === 'COMPLETED'),
    [sessions],
  )
  const days = relevant.map((s) => s.startDate.slice(0, 10)).sort()
  const filter: SessionListFilter = { from: days[0] ?? '', to: days[days.length - 1] ?? '' }
  const studio = useQuery({
    queryKey: agendaKeys.sessionList(filter),
    queryFn: ({ signal }) => listSessions(filter, signal),
    enabled: relevant.length > 0,
  })
  return useMemo(() => {
    if (!studio.data || relevant.length === 0) return new Set<Uuid>()
    const own = new Set(relevant.map((s) => s.id))
    return new Set([...conflictIds(studio.data.map(candidate))].filter((id) => own.has(id)))
  }, [studio.data, relevant])
}

function sessionTitle(session: SessionDetail, lookups: AgendaLookups, fallback: string): string {
  return lookups.courseName(session.courseId) || lookups.serviceName(session.serviceId) || fallback
}

function SessionRow({
  session,
  lookups,
  conflict,
}: {
  session: SessionDetail
  lookups: AgendaLookups
  conflict: boolean
}) {
  const { t } = useTranslation('clients')
  const locale = useLocale()
  const start = parseLocalDateTime(session.startDate)
  const to = `/agenda?${new URLSearchParams({
    vista: 'giorno',
    data: session.startDate.slice(0, 10),
    sessione: session.id,
  }).toString()}`
  const names = [...new Set(session.participants.map((p) => lookups.clientName(p.clientId)))]
    .sort((a, b) => a.localeCompare(b, 'it'))
    .join(' + ')
  return (
    <li>
      <Link
        to={to}
        data-testid="client-session"
        className="flex min-h-16 items-center gap-3 px-4 py-3 outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-accent"
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-sm text-muted-foreground">{formatDay(session.startDate, locale)}</p>
          <p className="flex items-baseline gap-2">
            <span className="tabular text-[0.9375rem]">{start ? formatTime(start) : ''}</span>
            <span className="min-w-0 flex-1 truncate text-[0.9375rem] font-semibold">
              {sessionTitle(session, lookups, t('sessions.noService'))}
            </span>
            <span className="tabular shrink-0 text-sm text-muted-foreground">
              {t('sessions.duration', { minutes: session.durationMinutes })}
            </span>
          </p>
          {names && <p className="truncate text-[0.9375rem]">{names}</p>}
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <span
                className={cn('size-2 shrink-0 rounded-full', statusDot[session.status])}
                aria-hidden="true"
              />
              {sessionStatusLabel(session.status)}
            </span>
            {conflict && (
              <span className="inline-flex items-center gap-1 font-medium text-warning">
                <AlertTriangle className="size-3.5" aria-hidden="true" />
                {t('sessions.conflict')}
              </span>
            )}
          </p>
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
      </Link>
    </li>
  )
}

/**
 * `/clienti/:clientId/appuntamenti`: Swift `ClientSessionsView` ("Storico appuntamenti").
 * Every session of the client, newest first, with a status filter (`?stato=`, every status
 * including Annullata) and the overlap badge; each row opens the session in the Agenda.
 */
export function ClientSessionsPage() {
  const { t } = useTranslation(['clients', 'common'])
  const { clientId = '' } = useParams()
  const isDesktop = useIsDesktop()
  const selectId = useId()
  const [params, setParams] = useSearchParams()
  const client = useClient(clientId)
  const sessions = useClientSessions(clientId)
  const lookups = useAgendaLookups()
  const conflicts = useConflicts(sessions.data)

  const rawStatus = params.get(STATUS_PARAM)
  const status = isSessionStatus(rawStatus) ? rawStatus : null
  const setStatus = (next: SessionStatus | null) => {
    setParams(
      (prev) => {
        const updated = new URLSearchParams(prev)
        if (next) updated.set(STATUS_PARAM, next)
        else updated.delete(STATUS_PARAM)
        return updated
      },
      { replace: true },
    )
  }

  const visible = useMemo(
    () =>
      (sessions.data ?? [])
        .filter((session) => status === null || session.status === status)
        .sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [sessions.data, status],
  )

  const clientPath = `/clienti/${encodeURIComponent(clientId)}`
  const back = isDesktop ? undefined : (
    <Button asChild variant="ghost" className="-ml-1 gap-0.5 px-2 text-link">
      <Link to={clientPath} replace>
        <ChevronLeft className="size-6" aria-hidden="true" />
        {t('sessions.backToClient')}
      </Link>
    </Button>
  )

  let content
  if (sessions.isPending) {
    content = <ListSkeleton rows={5} avatar={false} />
  } else if (sessions.isError) {
    content = (
      <EmptyState
        icon={AlertTriangle}
        title={t('sessions.loadError')}
        description={
          sessions.error instanceof NetworkError
            ? t('common:errors.network')
            : t('common:errors.generic')
        }
        action={
          <Button variant="outline" onClick={() => void sessions.refetch()}>
            {t('common:actions.retry')}
          </Button>
        }
      />
    )
  } else if (visible.length === 0) {
    content = (
      <EmptyState
        icon={CalendarDays}
        title={t('sessions.empty')}
        description={
          status ? t('sessions.emptyFiltered', { status: sessionStatusLabel(status) }) : undefined
        }
        action={
          status ? (
            <Button
              variant="outline"
              onClick={() => {
                setStatus(null)
              }}
            >
              {t('sessions.showAll')}
            </Button>
          ) : undefined
        }
      />
    )
  } else {
    content = (
      <>
        <ul
          className="divide-y overflow-hidden rounded-2xl border bg-card shadow-card"
          data-testid="client-sessions-list"
        >
          {visible.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              lookups={lookups}
              conflict={conflicts.has(session.id)}
            />
          ))}
        </ul>
        <p className="mt-3 px-1 text-sm text-muted-foreground" aria-live="polite">
          {t('sessions.count', { count: visible.length })}
        </p>
      </>
    )
  }

  return (
    <section aria-labelledby="client-sessions-title">
      <PageHeader
        title={t('sessions.title')}
        titleId="client-sessions-title"
        leading={back}
        subtitle={
          client.data ? (
            <Link
              to={clientPath}
              className="font-medium text-link underline-offset-4 outline-none hover:underline focus-visible:underline"
            >
              {fullName(client.data)}
            </Link>
          ) : undefined
        }
      >
        <div className="flex items-center gap-3">
          <label htmlFor={selectId} className="shrink-0 text-[0.9375rem] font-medium">
            {t('sessions.status')}
          </label>
          <NativeSelect
            id={selectId}
            value={status ?? ''}
            onChange={(event) => {
              const value = event.target.value
              setStatus(isSessionStatus(value) ? value : null)
            }}
            className="w-52 text-[0.9375rem]"
          >
            <option value="">{t('sessions.allStatuses')}</option>
            {SESSION_STATUSES.map((option) => (
              <option key={option} value={option}>
                {sessionStatusLabel(option)}
              </option>
            ))}
          </NativeSelect>
        </div>
      </PageHeader>
      <div className="mx-auto max-w-[1200px] px-4 pb-6 lg:px-8">
        <div className="max-w-3xl">{content}</div>
      </div>
    </section>
  )
}
