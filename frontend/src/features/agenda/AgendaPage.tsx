import { AlertTriangle, Ban, CalendarDays, EllipsisVertical, Plus } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { CalendarSlot, SessionDetail, Uuid } from '@/api/types'
import { EmptyState } from '@/components/app/EmptyState'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/cn'
import { parseLocalDateTime, toLocalDate } from '@/lib/dates'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useAgendaPreferences } from './useAgendaPreferences'
import { AgendaFilters, PeriodNavigator, PeriodSwitch } from './AgendaToolbar'
import { DayView, WeekList } from './DayView'
import { conflictIds } from './domain/conflicts'
import { matchesSlot } from './domain/filter'
import { daysOf, periodRange, shiftPeriod, visibleWeekDays } from './domain/period'
import { accountingTotals, scheduledMinutes, totalsAreComplete } from './domain/totals'
import { periodTitle } from './format'
import { MonthView } from './MonthView'
import { PeriodTotals } from './PeriodTotals'
import { RescheduleSheet } from './RescheduleSheet'
import { SessionDetailSheet } from './SessionDetailSheet'
import { SessionEditor } from './SessionEditor'
import { UnavailabilityEditor } from './UnavailabilityEditor'
import { WeekGrid } from './WeekGrid'
import { WeekStrip } from './WeekStrip'
import {
  APPOINTMENT_PARAM,
  MOVE_PARAM,
  SESSION_PARAM,
  START_PARAM,
  UNAVAILABILITY_PARAM,
  slotPeople,
  useAgendaLookups,
  useAgendaParams,
  useCalendar,
  useOpenAgendaSheet,
} from './useAgenda'

const startsIn = (slot: CalendarSlot, from: string, to: string) =>
  slot.start >= from && slot.start < to
const overlaps = (slot: CalendarSlot, from: string, to: string) =>
  slot.start < to && (slot.end > from || slot.start >= from)

function CalendarSkeleton() {
  const { t } = useTranslation('common')
  return (
    <div role="status" aria-live="polite" className="space-y-2">
      <span className="sr-only">{t('status.loading')}</span>
      {[0, 1, 2, 3, 4].map((index) => (
        <Skeleton key={index} aria-hidden="true" className="h-16 rounded-2xl" />
      ))}
    </div>
  )
}

/**
 * `/agenda` (Swift `AgendaView`). Phones: Giorno (hour rows), Settimana (list by day), Mese
 * (grid with dots), week strip, collapsible totals. Desktop: toolbar + totals panel and a
 * week/day time grid or the month grid. Sheets: `?sessione=` (detail), `?appuntamento=`
 * (editor), `?sposta=` (reschedule), `?indisponibilita=`.
 */
export function AgendaPage() {
  const { t } = useTranslation(['agenda', 'common'])
  const isDesktop = useIsDesktop()
  const params = useAgendaParams()
  const { period, date, status, query } = params
  const calendar = useCalendar(period, date)
  const preferences = useAgendaPreferences()
  const lookups = useAgendaLookups()
  const summaryReady = calendar.isSuccess && !calendar.isPlaceholderData
  const openSheet = useOpenAgendaSheet()

  const view = useMemo(() => {
    const slots = calendar.data ?? []
    const range = periodRange(period, date)
    const from = `${toLocalDate(range.start)}T00:00:00`
    const to = `${toLocalDate(range.end)}T00:00:00`
    const sessionSlots = slots.filter((s) => s.type === 'SESSION')
    const matching = sessionSlots.filter((slot) =>
      matchesSlot(slot, status, query, {
        clients: slotPeople(slot, lookups).map((p) => p.name),
        service: lookups.agendaServiceName(slot.serviceId),
        course: lookups.courseName(slot.courseId),
      }),
    )
    const sessions = matching.filter((s) => startsIn(s, from, to))
    const blocks = slots.filter((s) => s.type === 'UNAVAILABILITY' && overlaps(s, from, to))
    return {
      range,
      sessions,
      blocks,
      conflicts: conflictIds(sessionSlots),
      busyDays: new Set(matching.map((s) => s.start.slice(0, 10))),
      totals: accountingTotals(sessions, lookups.packages, range),
      totalsAvailable: totalsAreComplete(sessions),
      minutes: scheduledMinutes(sessions),
    }
  }, [calendar.data, period, date, status, query, lookups])

  const today = new Date()
  const isCurrent = today >= view.range.start && today < view.range.end
  const title = periodTitle(period, date)
  const onOpenSession = (id: Uuid) => {
    openSheet(SESSION_PARAM, id)
  }
  const onOpenBlock = (id: Uuid) => {
    openSheet(UNAVAILABILITY_PARAM, id)
  }
  const onCreateAt = (start: string) => {
    openSheet(APPOINTMENT_PARAM, 'new', { [START_PARAM]: start })
  }
  const newAppointment = () => {
    openSheet(APPOINTMENT_PARAM, 'new')
  }
  const newUnavailability = () => {
    openSheet(UNAVAILABILITY_PARAM, 'new')
  }
  /** A saved appointment outside the visible period: offer to jump to its day. */
  const onSaved = (saved: SessionDetail) => {
    const start = parseLocalDateTime(saved.startDate)
    if (!start) return
    if (start >= view.range.start && start < view.range.end) return
    toast.success(t('editor.saved'), {
      action: {
        label: t('editor.show'),
        onClick: () => {
          params.setDate(start)
        },
      },
    })
  }
  const shared = {
    sessions: view.sessions,
    blocks: view.blocks,
    lookups,
    conflicts: view.conflicts,
    onOpenSession,
    onOpenBlock,
  }

  let body
  if (calendar.isPending) {
    body = <CalendarSkeleton />
  } else if (calendar.isError) {
    body = (
      <EmptyState
        icon={AlertTriangle}
        title={t('loadError')}
        description={t('common:errors.generic')}
        action={
          <Button variant="outline" onClick={() => void calendar.refetch()}>
            {t('common:actions.retry')}
          </Button>
        }
      />
    )
  } else if (period === 'mese') {
    body = (
      <MonthView
        {...shared}
        date={date}
        variant={isDesktop ? 'full' : 'compact'}
        onShowDay={params.showDay}
      />
    )
  } else if (isDesktop) {
    const days =
      period === 'giorno'
        ? [view.range.start]
        : visibleWeekDays(daysOf(view.range), [...view.sessions, ...view.blocks])
    body = (
      <WeekGrid
        {...shared}
        days={days}
        busy={calendar.data}
        onCreateAt={onCreateAt}
        onMove={(id) => {
          openSheet(MOVE_PARAM, id)
        }}
      />
    )
  } else if (period === 'giorno') {
    body = (
      <DayView
        key={toLocalDate(date)}
        {...shared}
        day={date}
        onCreateAt={onCreateAt}
        busy={calendar.data}
        onMove={(id) => openSheet(MOVE_PARAM, id)}
      />
    )
  } else {
    body = (
      <WeekList
        key={toLocalDate(view.range.start)}
        {...shared}
        days={daysOf(view.range)}
        selected={date}
        busy={calendar.data}
        onMove={(id) => openSheet(MOVE_PARAM, id)}
      />
    )
  }

  const filters = (
    <AgendaFilters
      status={status}
      query={query}
      onStatusChange={params.setStatus}
      onQueryChange={params.setQuery}
      collapsible={!isDesktop}
    />
  )
  const totals = (
    <PeriodTotals
      totals={view.totals}
      summaryState={calendar.isError ? 'error' : summaryReady ? 'ready' : 'loading'}
      available={view.totalsAvailable && lookups.packagesReady}
      count={view.sessions.length}
      minutes={view.minutes}
      variant={isDesktop ? 'panel' : 'card'}
    />
  )

  return (
    <>
      <PageHeader
        title={t('title')}
        actions={
          isDesktop ? (
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={newUnavailability}>
                <Ban aria-hidden="true" />
                {t('newUnavailability')}
              </Button>
              <Button onClick={newAppointment}>
                <Plus aria-hidden="true" />
                {t('newAppointment')}
              </Button>
            </div>
          ) : (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="text-link"
                aria-label={t('newAppointment')}
                title={t('newAppointment')}
                onClick={newAppointment}
              >
                <Plus className="size-6" aria-hidden="true" />
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-link"
                    aria-label={t('moreActions')}
                    title={t('moreActions')}
                  >
                    <EllipsisVertical className="size-6" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-52">
                  <DropdownMenuItem className="min-h-11" onSelect={newUnavailability}>
                    <Ban aria-hidden="true" />
                    {t('newUnavailability')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="min-h-11"
                    onSelect={() => {
                      params.setDate(new Date())
                    }}
                  >
                    <CalendarDays aria-hidden="true" />
                    {t('today')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )
        }
      >
        {isDesktop ? (
          <div className="flex items-start justify-between gap-6">
            <div
              role="toolbar"
              aria-label={t('nav.toolbar')}
              className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3"
            >
              <PeriodSwitch period={period} onChange={params.setPeriod} className="w-[22rem]" />
              <PeriodNavigator
                title={title}
                isCurrent={isCurrent}
                onShift={(direction) => {
                  params.setDate(shiftPeriod(period, date, direction))
                }}
                onToday={() => {
                  params.setDate(new Date())
                }}
              />
              {filters}
            </div>
            {totals}
          </div>
        ) : (
          <div className="space-y-2">
            {period !== 'giorno' ? (
              <PeriodNavigator
                title={title}
                className="-mx-2 justify-between"
                onShift={(direction) => {
                  params.setDate(shiftPeriod(period, date, direction))
                }}
              />
            ) : (
              <>
                <p
                  aria-live="polite"
                  data-testid="period-title"
                  className="flex items-baseline gap-2 text-lg font-semibold"
                >
                  {title}
                  {isCurrent && (
                    <span className="text-xs font-semibold tracking-wide text-success uppercase">
                      {t('today')}
                    </span>
                  )}
                </p>
                {preferences.isError ? (
                  <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
                    {t('strip.preferencesError')}
                    <Button variant="outline" size="sm" onClick={() => void preferences.refetch()}>
                      {t('common:actions.retry')}
                    </Button>
                  </div>
                ) : preferences.data ? (
                  <WeekStrip
                    date={date}
                    busyDays={view.busyDays}
                    showWeekends={preferences.data.showWeekends}
                    onSelect={params.setDate}
                    onShiftWeek={(direction) => {
                      params.setDate(shiftPeriod('settimana', date, direction))
                    }}
                  />
                ) : (
                  <Skeleton className="h-14 w-full" />
                )}
              </>
            )}
            <PeriodSwitch period={period} onChange={params.setPeriod} />
            {filters}
            {period !== 'giorno' && totals}
          </div>
        )}
      </PageHeader>
      <div
        aria-busy={calendar.isFetching || undefined}
        className={cn(
          'mx-auto px-4 transition-opacity duration-150',
          isDesktop && period === 'settimana' ? 'lg:px-3' : 'max-w-[1200px] lg:px-8',
          calendar.isPlaceholderData && 'opacity-60',
        )}
      >
        {body}
        {!isDesktop && period === 'giorno' && <div className="mt-4">{totals}</div>}
      </div>
      <SessionDetailSheet />
      <SessionEditor onSaved={onSaved} />
      <RescheduleSheet />
      <UnavailabilityEditor />
    </>
  )
}
