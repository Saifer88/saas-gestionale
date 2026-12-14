import { AlertTriangle, Ban, CalendarDays, EllipsisVertical, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { CalendarSlot, SessionDetail, SessionDraft, SessionStatus, Uuid } from '@/api/types'
import { AddFab } from '@/components/app/AddFab'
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
import { addDays, formatDateTime, formatTime, parseLocalDateTime, toLocalDate } from '@/lib/dates'
import { useLocale } from '@/i18n'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { SessionAlertsContext, useAlertEnabled } from '@/features/alerts/alerts'
import { doubleBookings, doubleBookingsBySession } from '@/features/alerts/domain/doubleBooking'
import { packageAlertsBySession } from '@/features/alerts/domain/packageAlerts'
import { usePackageAlerts } from '@/features/alerts/usePackageAlerts'
import { useAgendaPreferences } from './useAgendaPreferences'
import { AgendaFilters, PeriodNavigator, PeriodSwitch } from './AgendaToolbar'
import { BatchPlanner } from './BatchPlanner'
import { DayView, WeekList } from './DayView'
import { BATCH_LIMIT, BATCH_WINDOW_SIZE, BATCH_WINDOW_STEP, batchDays, batchSlotBusy, batchStart, shiftBatchDays, type BatchRow } from './domain/batch'
import { conflictIds } from './domain/conflicts'
import { matchesSlot } from './domain/filter'
import { daysOf, periodRange, shiftPeriod, shiftWeekToEdge, visibleWeekDays } from './domain/period'
import { accountingTotals, scheduledMinutes, totalsAreComplete } from './domain/totals'
import { periodTitle } from './format'
import { MonthView } from './MonthView'
import { PeriodTotals } from './PeriodTotals'
import { ReminderPrompt, type ReminderRequest } from './Reminder'
import { RescheduleSheet } from './RescheduleSheet'
import { SessionDetailSheet } from './SessionDetailSheet'
import { SessionEditor } from './SessionEditor'
import { UnavailabilityEditor } from './UnavailabilityEditor'
import { WeekGrid } from './WeekGrid'
import { WeekStrip } from './WeekStrip'
import { AgendaFeedback, useBriefFeedback } from './feedback'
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
  useBusySlots,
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
  const locale = useLocale()
  const [moved, setMoved] = useBriefFeedback<SessionDetail>()
  const [reminder, setReminder] = useState<ReminderRequest | null>(null)
  const [destination, setDestination] = useState<SessionDetail | null>(null)
  const focusOnArrival = useRef<SessionDetail | null>(null)
  const calendarBody = useRef<HTMLDivElement>(null)
  const [justCompleted, setJustCompleted] = useBriefFeedback<{ id: Uuid; filter: SessionStatus }>()
  const isDesktop = useIsDesktop()
  const params = useAgendaParams()
  const nextBatchRowId = useRef(0)
  const [batch, setBatch] = useState<{ draft: SessionDraft; rows: BatchRow[] } | null>(null)
  const [batchWindowStart, setBatchWindowStart] = useState<Date | null>(null)
  const [selectionMessage, setSelectionMessage] = useState<string | null>(null)
  if (batch && params.appointment !== 'new') {
    setBatch(null)
    setSelectionMessage(null)
  }
  const { date, status, query } = params
  const period = batch ? (isDesktop ? 'settimana' : 'giorno') : params.period
  const calendar = useCalendar(period, date)
  const preferences = useAgendaPreferences()
  const mobileBatch = !!batch && !isDesktop
  const batchWeekends = isDesktop || !!preferences.data?.showWeekends
  const initialBatchDay = batch
    ? shiftBatchDays(date, batchWeekends, -1, BATCH_WINDOW_STEP)
    : date
  const batchWindowDays = batch && preferences.data
    ? batchDays(batchWindowStart ?? initialBatchDay, batchWeekends, BATCH_WINDOW_SIZE)
    : []
  const firstBatchDay = batchWindowDays[0]
  const lastBatchDay = batchWindowDays[batchWindowDays.length - 1]
  const batchQueryDays = firstBatchDay && lastBatchDay
    ? [addDays(firstBatchDay, -1), ...batchWindowDays, addDays(lastBatchDay, 1)]
    : []
  const batchBusy = useBusySlots(batchQueryDays, !!batch)
  const batchBusyError = batchBusy.queries.some((query) => query.isError)
  const batchBusyPending = batchBusy.isPending || batchBusy.queries.some((query) => query.isFetching)
  const lookups = useAgendaLookups()
  const summaryReady = calendar.isSuccess && !calendar.isPlaceholderData
  const openSheet = useOpenAgendaSheet()

  useEffect(() => {
    const target = focusOnArrival.current
    if (!target || !summaryReady || period !== 'giorno' || params.dateKey !== target.startDate.slice(0, 10)) {
      return
    }
    const cards = calendarBody.current?.querySelectorAll<HTMLElement>('[data-session-id]') ?? []
    const card = Array.from(cards).find((el) => el.dataset.sessionId === target.id)
    if (card) {
      card.querySelector('button')?.focus()
      setMoved({ ...target })
    }
    focusOnArrival.current = null
  }, [params.dateKey, params.sessionId, destination, period, summaryReady, setMoved])

  const view = useMemo(() => {
    const slots = calendar.data ?? []
    const range = periodRange(period, date)
    const from = `${toLocalDate(range.start)}T00:00:00`
    const to = `${toLocalDate(range.end)}T00:00:00`
    const sessionSlots = slots.filter((s) => s.type === 'SESSION')
    const matches = (slot: CalendarSlot, ignoreStatus = false) =>
      matchesSlot(slot, ignoreStatus ? null : status, query, {
        clients: slotPeople(slot, lookups).map((p) => p.name),
        service: lookups.agendaServiceName(slot.serviceId),
        course: lookups.courseName(slot.courseId),
      })
    const matching = batch ? sessionSlots : sessionSlots.filter((slot) => matches(slot))
    const sessions = matching.filter((s) => startsIn(s, from, to))
    // Keep the just-completed row in place briefly without counting it in filtered totals.
    const retained = !batch && justCompleted?.filter === status && sessionSlots.find((slot) =>
      slot.id === justCompleted.id &&
      slot.status === 'COMPLETED' &&
      startsIn(slot, from, to) &&
      matches(slot, true),
    )
    const blocks = slots.filter((s) => s.type === 'UNAVAILABILITY' && overlaps(s, from, to))
    return {
      range,
      sessions,
      displaySessions: retained ? [...sessions, retained] : sessions,
      blocks,
      conflicts: conflictIds(sessionSlots),
      busyDays: new Set(matching.map((s) => s.start.slice(0, 10))),
      totals: accountingTotals(sessions, lookups.packages, range),
      totalsAvailable: totalsAreComplete(sessions),
      minutes: scheduledMinutes(sessions),
    }
  }, [calendar.data, period, date, status, query, lookups, justCompleted, batch])

  const doubleBookingAlert = useAlertEnabled('doubleBookingAlert')
  const packageAlerts = usePackageAlerts()
  const packageIndex = useMemo(() => packageAlertsBySession(packageAlerts), [packageAlerts])
  const doubleBookingIndex = useMemo(
    () =>
      doubleBookingAlert
        ? doubleBookingsBySession(
            doubleBookings(
              (calendar.data ?? [])
                .filter((slot) => slot.type === 'SESSION')
                .map((slot) => ({
                  id: slot.id,
                  start: slot.start,
                  status: slot.status,
                  serviceId: slot.serviceId,
                  courseId: slot.courseId,
                  clientIds: slot.participants?.map((p) => p.clientId) ?? slot.clientIds,
                })),
            ),
          )
        : new Map(),
    [calendar.data, doubleBookingAlert],
  )
  const alerts = useMemo(
    () => ({ doubleBookings: doubleBookingIndex, packages: packageIndex }),
    [doubleBookingIndex, packageIndex],
  )

  const today = new Date()
  const isCurrent = today >= view.range.start && today < view.range.end
  const title = periodTitle(period, date)
  const onOpenSession = (id: Uuid) => {
    if (!batch) openSheet(SESSION_PARAM, id)
  }
  const onOpenBlock = (id: Uuid) => {
    if (!batch) openSheet(UNAVAILABILITY_PARAM, id)
  }
  const setBatchRows = (rows: BatchRow[]) => {
    setBatch((current) => current && { ...current, rows })
    setSelectionMessage(null)
  }
  const busySlots = batch ? batchBusy.slots : calendar.data ?? []
  const batchSlots = batch ? {
    rows: batch.rows,
    duration: batch.draft.durationMinutes,
    unavailable: (start: string) =>
      batchBusyPending || batchBusyError ||
      batchSlotBusy(start, batch.draft.durationMinutes, busySlots),
  } : undefined
  const onCreateAt = (start: string) => {
    if (batch && batchSlots) {
      const value = batchStart(start)
      const existing = batch.rows.find((row) => row.start === value)
      if (existing) setBatchRows(batch.rows.filter((row) => row.id !== existing.id))
      else if (batch.rows.length >= BATCH_LIMIT) setSelectionMessage(t('batch.limit', { count: BATCH_LIMIT }))
      else if (!batchSlots.unavailable(start)) {
        setBatchRows([...batch.rows, { id: String(++nextBatchRowId.current), start: value }])
      }
      return
    }
    openSheet(APPOINTMENT_PARAM, 'new', { [START_PARAM]: start })
  }
  const startBatch = (draft: SessionDraft) => {
    const first = parseLocalDateTime(draft.startDate)
    if (!first) {
      toast.error(t('batch.invalidStart'))
      return
    }
    setBatch({ draft, rows: [{ id: String(++nextBatchRowId.current), start: batchStart(draft.startDate) }] })
    setBatchWindowStart(null)
    params.setDate(first)
  }
  const newAppointment = () => {
    openSheet(APPOINTMENT_PARAM, 'new')
  }
  const newUnavailability = () => {
    openSheet(UNAVAILABILITY_PARAM, 'new')
  }
  // Provisional appointments are reminded only once confirmed (see `remindable`).
  const onConfirmed = (session: SessionDetail) => {
    setReminder({ kind: 'new', sessions: [session] })
  }
  const onMoved = (saved: SessionDetail, previousStart: string) => {
    setReminder({ kind: 'moved', sessions: [saved] })
    setMoved(saved)
    const changedDay = previousStart.slice(0, 10) !== saved.startDate.slice(0, 10)
    setDestination(changedDay ? saved : null)
    if (!changedDay) {
      toast.success(t('reschedule.done'), {
        id: 'agenda-move',
        description: t('reschedule.atTime', { time: formatTime(saved.startDate) }),
      })
    }
  }
  const destinationNotice = destination && (
    <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm">
      <p role="status" className="mr-auto">
        <strong>{t('reschedule.done')}</strong> · {formatDateTime(destination.startDate, locale)}
      </p>
      <Button
        size="sm"
        onClick={() => {
          const day = parseLocalDateTime(destination.startDate)
          if (day) {
            focusOnArrival.current = destination
            params.showDay(day, true)
          }
          setDestination(null)
        }}
      >
        {t('reschedule.goToDay')}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setDestination(null)}>
        {t('detail.close')}
      </Button>
    </div>
  )
  /** New bookings outside the visible period can be opened without navigating automatically. */
  const onSaved = (saved: SessionDetail, previousStart?: string, previousStatus?: SessionStatus) => {
    if (previousStatus === 'PROVISIONAL' && saved.status === 'PLANNED') onConfirmed(saved)
    else if (previousStart && previousStart.slice(0, 16) !== saved.startDate.slice(0, 16)) {
      onMoved(saved, previousStart)
      return
    }
    if (!previousStatus) setReminder({ kind: 'new', sessions: [saved] })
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
    sessions: view.displaySessions,
    blocks: view.blocks,
    lookups,
    conflicts: view.conflicts,
    onOpenSession,
    onOpenBlock,
  }

  let body
  if (batch && preferences.isPending) {
    body = <CalendarSkeleton />
  } else if (batch && preferences.isError) {
    body = (
      <EmptyState
        icon={AlertTriangle}
        title={t('loadError')}
        description={t('common:errors.generic')}
        action={
          <Button variant="outline" onClick={() => {
            void preferences.refetch()
          }}>
            {t('common:actions.retry')}
          </Button>
        }
      />
    )
  } else if (batch && batchSlots) {
    const sessions = busySlots.filter((slot) => slot.type === 'SESSION')
    body = (
      <>
      {batchBusyError ? (
        <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
          {t('loadError')}
          <Button variant="outline" size="sm" onClick={() => {
            for (const query of batchBusy.queries) if (query.isError) void query.refetch()
          }}>{t('common:actions.retry')}</Button>
        </div>
      ) : batchBusyPending ? (
        <p role="status" className="text-sm text-muted-foreground">{t('common:status.loading')}</p>
      ) : null}
      <WeekGrid
        days={batchWindowDays}
        sessions={sessions}
        blocks={busySlots.filter((slot) => slot.type === 'UNAVAILABILITY')}
        busy={busySlots}
        lookups={lookups}
        conflicts={conflictIds(sessions)}
        onOpenSession={onOpenSession}
        onOpenBlock={onOpenBlock}
        onCreateAt={onCreateAt}
        batch={batchSlots}
        onMove={onOpenSession}
        compactBatch={mobileBatch}
        batchAnchor={toLocalDate(batchDays(date, batchWeekends, 1)[0] ?? date)}
        onBatchShift={(direction) => setBatchWindowStart((start) =>
          shiftBatchDays(start ?? initialBatchDay, batchWeekends, direction, BATCH_WINDOW_STEP),
        )}
      />
      </>
    )
  } else if (calendar.isPending) {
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
        : batch
          ? daysOf(view.range)
          : visibleWeekDays(daysOf(view.range), [...view.displaySessions, ...view.blocks])
    body = (
      <WeekGrid
        {...shared}
        days={days}
        busy={calendar.data}
        onCreateAt={onCreateAt}
        batch={batchSlots}
        onMove={(id) => {
          if (!batch) openSheet(MOVE_PARAM, id)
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
        batch={batchSlots}
        busy={calendar.data}
        onMove={(id) => { if (!batch) openSheet(MOVE_PARAM, id) }}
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
    <AgendaFeedback.Provider value={{
      moved,
      onMoved,
      onConfirmed,
      keepCompleted: (id) => {
        if (status === 'PLANNED' || status === 'PROVISIONAL') setJustCompleted({ id, filter: status })
      },
    }}>
      <PageHeader
        title={t('title')}
        actions={
          batch ? undefined : isDesktop ? (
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
              <AddFab label={t('newAppointment')} onClick={newAppointment} />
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
        {!batch && (isDesktop ? (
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
                      params.setDate(shiftWeekToEdge(date, direction, preferences.data.showWeekends))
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
        ))}
      </PageHeader>
      <div
        ref={calendarBody}
        aria-busy={(batch ? batchBusyPending : calendar.isFetching) || undefined}
        className={cn(
          'mx-auto px-4 transition-opacity duration-150',
          isDesktop && period === 'settimana' ? 'lg:px-3' : 'max-w-[1200px] lg:px-8',
          calendar.isPlaceholderData && 'opacity-60',
        )}
      >
        {batch && (
          <BatchPlanner
            draft={batch.draft}
            rows={batch.rows}
            onRowsChange={setBatchRows}
            selectionMessage={selectionMessage}
            onClose={params.closeBatch}
            onSaved={(sessions) => setReminder({ kind: 'new', sessions })}
          >
            {body}
          </BatchPlanner>
        )}
        {!batch && params.sessionId !== destination?.id && destinationNotice}
        {!batch && (
          <SessionAlertsContext.Provider value={alerts}>{body}</SessionAlertsContext.Provider>
        )}
        {!batch && !isDesktop && period === 'giorno' && <div className="mt-4">{totals}</div>}
      </div>
      <SessionDetailSheet notice={params.sessionId === destination?.id ? destinationNotice : null} />
      {!batch && <SessionEditor onSaved={onSaved} onPlanMultiple={startBatch} />}
      <RescheduleSheet />
      <UnavailabilityEditor />
      <ReminderPrompt request={reminder} onClose={() => setReminder(null)} />
    </AgendaFeedback.Provider>
  )
}
