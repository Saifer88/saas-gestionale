import {
  AlertTriangle,
  BadgeEuro,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock3,
  Trophy,
  UsersRound,
  XCircle,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { SessionDetail } from '@/api/types'
import { EmptyState } from '@/components/app/EmptyState'
import { ListSkeleton } from '@/components/app/ListSkeleton'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { sessionEnd } from '@/features/agenda/format'
import { useAgendaLookups, useSessionActions } from '@/features/agenda/useAgenda'
import { useNow } from '@/features/agenda/useNow'
import { cn } from '@/lib/cn'
import { BariWeather } from './BariWeather'
import { WorkdayProgress } from './WorkdayProgress'
import { NextBooking } from './NextBooking'
import { useTodayIssues } from './useTodayIssues'
import {
  formatDateTime,
  formatLocalDateTime,
  formatLongDay,
  formatTime,
  toLocalDate,
} from '@/lib/dates'

type CloseChoice = 'complete' | 'paid' | 'unpaid' | 'paidAll' | 'cancel'

const actionIcons = {
  complete: CheckCircle2,
  paid: BadgeEuro,
  unpaid: Clock3,
  paidAll: UsersRound,
  detail: ClipboardList,
  cancel: XCircle,
}

function choices(session: SessionDetail): (CloseChoice | 'detail')[] {
  const direct = session.participants.some((p) => p.packageId === null)
  if (session.participants.length > 1) return [direct ? 'paidAll' : 'complete', 'detail', 'cancel']
  return direct ? ['paid', 'unpaid', 'cancel'] : ['complete', 'cancel']
}

export function TodayPage() {
  const { t } = useTranslation(['overview', 'agenda', 'common'])
  const now = useNow()
  const day = toLocalDate(now)
  const time = formatLocalDateTime(now)
  const lookups = useAgendaLookups()
  const { planned, provisional, sessions, issues } = useTodayIssues(now, lookups.clientName)
  const actions = useSessionActions()
  const [showEarlier, setShowEarlier] = useState(true)
  const [notice, setNotice] = useState('')
  const rest = sessions.filter(
    (session) => session.startDate.startsWith(day) && sessionEnd(session) > time,
  )
  const next = rest.find((session) => session.startDate > time)
  const agenda = `/agenda?vista=giorno&data=${day}`
  const detail = (session: SessionDetail) =>
    `/agenda?vista=giorno&data=${session.startDate.slice(0, 10)}&sessione=${encodeURIComponent(session.id)}`
  const label = (session: SessionDetail, context: 'schedule' | 'issue' = 'schedule') => {
    const people = [...new Set(session.participants.map((p) => p.clientId))]
    const when = session.startDate.startsWith(day)
      ? formatTime(session.startDate)
      : formatDateTime(session.startDate)
    if (context === 'issue')
      return [when, people.map(lookups.clientName).join(', ')].filter(Boolean).join(' · ')
    return [
      when,
      lookups.courseName(session.courseId) ||
        lookups.agendaServiceName(session.serviceId) ||
        t('agenda:detail.fallbackTitle'),
      people.length === 1 && people[0]
        ? lookups.clientName(people[0])
        : t('today.participants', { count: people.length }),
    ].join(' · ')
  }
  const todayIssues = issues.filter(({ slot }) => slot.startDate.startsWith(day))
  const earlierIssues = issues.filter(({ slot }) => !slot.startDate.startsWith(day))
  const applyAction = async (session: SessionDetail, choice: CloseChoice) => {
    if (actions.isPending) return
    const complete = choice !== 'cancel'
    setNotice('')
    const ok = await actions.run(
      complete
        ? {
            type: 'complete',
            id: session.id,
            start: session.startDate,
            participants: session.participants,
            paid: choice === 'complete' ? undefined : choice !== 'unpaid',
          }
        : { type: 'status', id: session.id, status: 'CANCELLED' },
    )
    if (ok) setNotice(`${label(session, 'issue')} · ${t(`today.results.${choice}`)}`)
  }

  return (
    <>
      <PageHeader
        title={t('today.title')}
        subtitle={
          <div className="flex flex-wrap items-start justify-between gap-2">
            <span>{formatLongDay(now)}</span>
            <WorkdayProgress now={now} />
          </div>
        }
        titleAside={<BariWeather now={now} />}
      />
      {planned.isError || provisional.isError ? (
        <EmptyState
          title={t('agenda:loadError')}
          icon={AlertTriangle}
          action={
            <Button
              variant="outline"
              onClick={() => {
                void planned.refetch()
                void provisional.refetch()
              }}
            >
              {t('common:actions.retry')}
            </Button>
          }
        />
      ) : planned.isPending || provisional.isPending ? (
        <ListSkeleton />
      ) : (
        <div className="mx-auto grid max-w-[1200px] gap-4 px-4 lg:grid-cols-2 lg:px-8">
          <section
            aria-labelledby="today-attention"
            className="rounded-2xl border bg-card p-4 sm:p-6 lg:col-span-2"
          >
            <h2 id="today-attention" className="font-semibold">
              {t('today.attention')}
            </h2>
            {lookups.packagesReady && !issues.length && (
              <p className="mt-2">{t('today.clear')}</p>
            )}
            {[
              { group: todayIssues, historical: false },
              { group: earlierIssues, historical: true },
            ].map(
              ({ group, historical }) =>
                group.length > 0 && (
                  <div key={historical ? 'previous' : 'today'}>
                    {historical && (
                      <Button
                        variant="link"
                        aria-expanded={showEarlier}
                        aria-controls="earlier-issues"
                        onClick={() => setShowEarlier(!showEarlier)}
                      >
                        {t(showEarlier ? 'today.hideEarlier' : 'today.showEarlier', {
                          count: group.length,
                        })}
                      </Button>
                    )}
                    <ul
                      id={historical ? 'earlier-issues' : undefined}
                      hidden={historical && !showEarlier}
                      className="divide-y"
                    >
                      {(!historical || showEarlier) &&
                        group.map(({ slot, reason, overdue, blocked }) => (
                          <li key={slot.id} className="py-1.5">
                            <Link
                              to={detail(slot)}
                              className="block rounded text-sm leading-tight text-link"
                            >
                              <span className="block text-xs leading-tight text-muted-foreground">
                                {reason}
                              </span>
                              <span className="font-medium">{label(slot, 'issue')}</span>
                            </Link>
                            {overdue && (
                              <div className="mt-1 grid grid-flow-col auto-cols-fr gap-1">
                                {choices(slot).map((choice) => {
                                  const Icon = actionIcons[choice]
                                  const compact =
                                    'h-auto min-h-9 gap-1 py-1 text-xs leading-tight whitespace-normal has-[>svg]:px-1'
                                  return choice === 'detail' ? (
                                    <Button
                                      key={choice}
                                      asChild
                                      variant="outline"
                                      size="sm"
                                      className={compact}
                                    >
                                      <Link to={detail(slot)}>
                                        <Icon className="size-4" aria-hidden="true" />
                                        {t('today.openDetail')}
                                      </Link>
                                    </Button>
                                  ) : (
                                    <Button
                                      key={choice}
                                      size="sm"
                                      className={compact}
                                      variant={choice === 'cancel' ? 'ghost' : 'outline'}
                                      disabled={
                                        actions.isPending || (blocked && choice !== 'cancel')
                                      }
                                      onClick={() => void applyAction(slot, choice)}
                                    >
                                      <Icon
                                        className={
                                          choice === 'cancel'
                                            ? 'size-4 text-destructive'
                                            : choice === 'unpaid'
                                              ? 'size-4 text-warning'
                                              : 'size-4 text-success'
                                        }
                                        aria-hidden="true"
                                      />
                                      {t(`today.choices.${choice}`)}
                                    </Button>
                                  )
                                })}
                              </div>
                            )}
                          </li>
                        ))}
                    </ul>
                  </div>
                ),
            )}
            <p role="status">{notice}</p>
            {lookups.packagesFailed ? (
              <div role="alert" className="mt-2">
                <p>{t('today.packageError')}</p>
                <Button variant="link" onClick={() => void lookups.retryPackages()}>
                  {t('common:actions.retry')}
                </Button>
              </div>
            ) : (
              !lookups.packagesReady && <p role="status">{t('common:status.loading')}</p>
            )}
          </section>
          <div className="min-w-0 space-y-3 empty:hidden">
            <NextBooking now={now} lookups={lookups} />
          </div>
          <section
            aria-labelledby="today-rest"
            className="rounded-2xl border bg-card p-4 sm:p-6 lg:col-span-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="today-rest" className="font-semibold">
                {t('today.remaining')}
              </h2>
              <Button asChild variant="outline">
                <Link to={agenda}>{t('today.agenda')}</Link>
              </Button>
            </div>
            {rest.length ? (
              <ul className="divide-y">
                {rest.map((slot) => {
                  const isNext = slot.id === next?.id
                  return (
                    <li key={slot.id}>
                      <Link
                        to={detail(slot)}
                        className={cn(
                          'flex min-h-11 items-center justify-between gap-2 rounded text-link',
                          isNext && 'bg-primary/5 px-3 font-semibold ring-1 ring-primary/15',
                        )}
                      >
                        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                          <span>{label(slot)}</span>
                          {isNext && (
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                              {t('today.next')}
                            </span>
                          )}
                        </span>
                        <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <div
                role="status"
                className="flex flex-col items-center gap-2 py-8 text-center text-muted-foreground"
              >
                <Trophy className="size-8 text-primary" aria-hidden="true" />
                <p className="font-medium text-foreground">{t('today.noRemaining')}</p>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  )
}
