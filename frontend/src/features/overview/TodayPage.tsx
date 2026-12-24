import {
  AlertTriangle,
  BadgeEuro,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock3,
  Trophy,
  UserX,
  UsersRound,
  XCircle,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { SessionDetail } from '@/api/types'
import { EmptyState } from '@/components/app/EmptyState'
import { ListSkeleton } from '@/components/app/ListSkeleton'
import { MoneyText } from '@/components/app/MoneyText'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { UpcomingAlerts } from '@/features/alerts/UpcomingAlerts'
import { sessionEnd } from '@/features/agenda/format'
import { useAgendaLookups, useSessionActions } from '@/features/agenda/useAgenda'
import { useNow } from '@/features/agenda/useNow'
import { cn } from '@/lib/cn'
import { BariWeather } from './BariWeather'
import { WorkdayProgress } from './WorkdayProgress'
import { NextBooking } from './NextBooking'
import { useTodayIssues } from './useTodayIssues'
import {
  addDays,
  formatDateTime,
  formatLocalDateTime,
  formatLongDay,
  formatTime,
  toLocalDate,
} from '@/lib/dates'

type CloseChoice = 'complete' | 'paid' | 'unpaid' | 'paidAll' | 'noShow' | 'cancel'

const actionIcons = {
  complete: CheckCircle2,
  paid: BadgeEuro,
  unpaid: Clock3,
  paidAll: UsersRound,
  noShow: UserX,
  detail: ClipboardList,
  cancel: XCircle,
}

function choices(session: SessionDetail): (CloseChoice | 'detail')[] {
  const direct = session.participants.some((p) => p.packageId === null)
  if (session.participants.length > 1)
    return [direct ? 'paidAll' : 'complete', 'detail', 'noShow', 'cancel']
  return direct ? ['paid', 'unpaid', 'noShow', 'cancel'] : ['complete', 'noShow', 'cancel']
}

/**
 * "Oggi" (`/panoramica/oggi`): sidebar on desktop, header bell on phones. Next booking,
 * "Da sistemare", "Avvisi" and the rest of the day.
 */
export function TodayPage() {
  const { t } = useTranslation(['overview', 'agenda', 'common'])
  const now = useNow()
  const day = toLocalDate(now)
  const time = formatLocalDateTime(now)
  const lookups = useAgendaLookups()
  const { planned, provisional, sessions, issues, count } = useTodayIssues(now, lookups.clientName)
  const actions = useSessionActions()
  const [showEarlier, setShowEarlier] = useState(false)
  const [notice, setNotice] = useState('')
  const rest = sessions.filter(
    (session) => session.startDate.startsWith(day) && sessionEnd(session) > time,
  )
  const next = rest.find((session) => session.startDate > time)
  const agenda = `/agenda?vista=giorno&data=${day}`
  const detail = (session: SessionDetail) =>
    `/agenda?vista=giorno&data=${session.startDate.slice(0, 10)}&sessione=${encodeURIComponent(session.id)}`
  const sessionDetails = (session: SessionDetail) => {
    const people = [...new Set(session.participants.map((p) => p.clientId))]
    const names = people.map(lookups.clientName)
    return {
      title:
        lookups.courseName(session.courseId) ||
        lookups.agendaServiceName(session.serviceId) ||
        t('agenda:detail.fallbackTitle'),
      participants:
        people.length === 1 && people[0]
          ? lookups.clientName(people[0])
          : t('today.participants', { count: people.length }),
      issueParticipants: names.join(', '),
    }
  }
  const label = (session: SessionDetail, context: 'schedule' | 'issue' = 'schedule') => {
    const details = sessionDetails(session)
    const when = session.startDate.startsWith(day)
      ? formatTime(session.startDate)
      : formatDateTime(session.startDate)
    if (context === 'issue') return [when, details.issueParticipants].filter(Boolean).join(' · ')
    return [when, details.title, details.participants].join(' · ')
  }
  // Hidden only once packages are verified: a pending or failed check still shows the card.
  const attentionClear = lookups.packagesReady && !lookups.packagesFailed && issues.length === 0
  // The last two days by default; older lessons left open behind "Mostra altro".
  const todayIssues = issues.filter((issue) => issue.recent)
  const earlierIssues = issues.filter((issue) => !issue.recent)
  const yesterday = toLocalDate(addDays(now, -1))
  const applyAction = async (session: SessionDetail, choice: CloseChoice) => {
    if (actions.isPending) return
    setNotice('')
    const status = choice === 'cancel' ? 'CANCELLED' : choice === 'noShow' ? 'NO_SHOW' : null
    const ok = await actions.run(
      status
        ? { type: 'status', id: session.id, status }
        : {
            type: 'complete',
            id: session.id,
            start: session.startDate,
            participants: session.participants,
            paid: choice === 'complete' ? undefined : choice !== 'unpaid',
          },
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
        <div
          className="mx-auto grid max-w-[1200px] gap-4 px-4 lg:grid-cols-2 lg:px-8"
        >
          <div className="min-w-0 space-y-3 empty:hidden">
            <NextBooking now={now} lookups={lookups} />
          </div>
          {attentionClear ? (
            // Nothing to fix: no card. The outcome of the last quick action is still announced.
            <p role="status" className="sr-only">
              {notice}
            </p>
          ) : (
            <section
              aria-labelledby="today-attention"
              aria-describedby={
                count !== undefined ? 'today-attention-count-description' : undefined
              }
              className="rounded-2xl border bg-card p-4 sm:p-6 lg:col-span-2"
            >
              <h2 id="today-attention" className="flex items-center gap-2 font-semibold">
                {t('today.attention')}
                {count !== undefined && (
                  <span
                    aria-hidden="true"
                    data-testid="today-attention-count"
                    className="inline-flex min-w-6 items-center justify-center rounded-full bg-primary/10 px-2 py-0.5 text-sm tabular-nums text-primary"
                  >
                    {count}
                  </span>
                )}
              </h2>
              {count !== undefined && (
                <p id="today-attention-count-description" className="sr-only">
                  {t('today.attentionCount', { count })}
                </p>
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
                          group.map(({ slot, reason, closable, blocked }) => {
                            const sessionChoices = choices(slot)
                            const hasCompletionChoices =
                              sessionChoices.includes('paid') && sessionChoices.includes('unpaid')
                            const hasPaymentPrimary =
                              sessionChoices.includes('paid') || sessionChoices.includes('paidAll')
                            const directParticipant =
                              slot.participants.length === 1 &&
                              slot.participants[0]?.packageId === null
                                ? slot.participants[0]
                                : null
                            return (
                              <li key={slot.id} className="py-3">
                                <Link
                                  to={detail(slot)}
                                  className="flex min-h-11 items-center gap-3 rounded-lg"
                                >
                                  <span className="flex w-14 shrink-0 flex-col">
                                    <span className="text-base leading-tight font-semibold tabular-nums text-foreground">
                                      {formatTime(slot.startDate)}
                                    </span>
                                    {!slot.startDate.startsWith(day) && (
                                      <span className="text-xs text-muted-foreground">
                                        {slot.startDate.startsWith(yesterday)
                                          ? t('today.yesterday')
                                          : `${slot.startDate.slice(8, 10)}/${slot.startDate.slice(5, 7)}`}
                                      </span>
                                    )}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block text-base leading-snug font-semibold text-foreground">
                                      {sessionDetails(slot).issueParticipants ||
                                        sessionDetails(slot).title}
                                    </span>
                                    <span className="block text-xs leading-snug text-muted-foreground">
                                      {reason}
                                    </span>
                                  </span>
                                  <ChevronRight
                                    className="size-4 shrink-0 text-muted-foreground"
                                    aria-hidden="true"
                                  />
                                </Link>
                                {closable && (
                                  <div
                                    className={cn(
                                      'mt-2 grid gap-2',
                                      hasCompletionChoices
                                        ? 'grid-cols-2 sm:grid-cols-4'
                                        : hasPaymentPrimary
                                          ? 'grid-cols-3 md:grid-cols-5'
                                          : // Phones: "Completa" alone on the first row, the rest on the second.
                                            sessionChoices.includes('detail')
                                            ? 'grid-cols-3 sm:grid-cols-4'
                                            : 'grid-cols-2 sm:grid-cols-4',
                                    )}
                                  >
                                    {sessionChoices.map((choice) => {
                                      const renderAction = (action: CloseChoice | 'detail') => {
                                        const Icon = actionIcons[action]
                                        const paymentPrimary =
                                          action === 'paid' || action === 'paidAll'
                                        const compact =
                                          'h-auto min-h-11 w-full min-w-0 gap-1 px-2 py-2 text-left text-xs leading-snug whitespace-nowrap has-[>svg]:px-2'
                                        return action === 'detail' ? (
                                          <Button
                                            key={action}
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
                                            key={action}
                                            size="sm"
                                            className={cn(
                                              compact,
                                              action === 'complete' &&
                                                'col-span-full bg-success text-success-foreground hover:bg-success/90 sm:col-span-1',
                                              paymentPrimary &&
                                                (hasCompletionChoices
                                                  ? 'bg-success text-success-foreground hover:bg-success/90'
                                                  : 'col-span-3 bg-success text-success-foreground hover:bg-success/90 md:col-span-2'),
                                            )}
                                            variant={
                                              paymentPrimary || action === 'complete'
                                                ? 'default'
                                                : 'outline'
                                            }
                                            disabled={
                                              actions.isPending ||
                                              (blocked &&
                                                action !== 'cancel' &&
                                                action !== 'noShow')
                                            }
                                            onClick={() => void applyAction(slot, action)}
                                          >
                                            <Icon
                                              className={
                                                paymentPrimary || action === 'complete'
                                                  ? 'size-4 text-success-foreground'
                                                  : action === 'cancel'
                                                    ? 'size-4 text-destructive'
                                                    : 'size-4 text-warning'
                                              }
                                              aria-hidden="true"
                                            />
                                            {t(`today.choices.${action}`)}
                                          </Button>
                                        )
                                      }
                                      if (choice === 'unpaid' && hasCompletionChoices) return null
                                      if (choice !== 'paid' || !hasCompletionChoices)
                                        return renderAction(choice)
                                      return (
                                        <div
                                          key="completed"
                                          role="group"
                                          aria-labelledby={`completed-${slot.id}`}
                                          className="relative col-span-2 grid min-w-0 grid-cols-2 gap-2 rounded-xl border border-success/25 px-2 pt-3 pb-2 sm:col-span-2"
                                        >
                                          {/* Both labels sit on the top border (a <legend> would cut it open). */}
                                          <span
                                            id={`completed-${slot.id}`}
                                            className="absolute top-0 left-2 -translate-y-1/2 bg-card px-1 text-xs leading-4 font-medium text-success"
                                          >
                                            {t('today.completed')}
                                          </span>
                                          {directParticipant && (
                                            <span className="absolute top-0 right-2 inline-flex -translate-y-1/2 items-center gap-1 bg-card px-1 text-xs leading-4 font-medium text-foreground">
                                              <MoneyText
                                                cents={directParticipant.priceCents}
                                                peek={false}
                                                wholeEuros
                                                className="font-semibold tabular-nums"
                                              />
                                              <span className="text-muted-foreground">
                                                {t(
                                                  directParticipant.black
                                                    ? 'common:accounting.black'
                                                    : 'common:accounting.white',
                                                )}
                                              </span>
                                            </span>
                                          )}
                                          {sessionChoices
                                            .filter(
                                              (action) => action === 'paid' || action === 'unpaid',
                                            )
                                            .map(renderAction)}
                                        </div>
                                      )
                                    })}
                                  </div>
                                )}
                              </li>
                            )
                          })}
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
          )}
          <UpcomingAlerts now={now} lookups={lookups} className="lg:col-span-2" />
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
                  const isOngoing = slot.startDate <= time && sessionEnd(slot) > time
                  const details = sessionDetails(slot)
                  const status = isNext
                    ? t('today.next')
                    : isOngoing
                      ? t('today.inProgress')
                      : undefined
                  return (
                    <li key={slot.id}>
                      <Link
                        to={detail(slot)}
                        className={cn(
                          'grid min-h-14 grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded px-2 py-2',
                          isNext && 'bg-primary/5 ring-1 ring-primary/15',
                        )}
                      >
                        <span
                          className={cn(
                            'text-sm font-semibold tabular-nums',
                            isNext ? 'text-primary' : 'text-foreground',
                          )}
                        >
                          {formatTime(slot.startDate)}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[0.9375rem] leading-snug font-semibold text-foreground">
                            {details.participants}
                          </span>
                          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-sm leading-snug text-muted-foreground">
                              {details.title}
                            </span>
                            {status && (
                              <span
                                className={cn(
                                  'whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium',
                                  isNext
                                    ? 'bg-primary/10 text-primary'
                                    : 'bg-success/10 text-success',
                                )}
                              >
                                {status}
                              </span>
                            )}
                          </span>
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
