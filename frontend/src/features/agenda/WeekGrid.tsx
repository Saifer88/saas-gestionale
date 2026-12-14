import {
  AlertTriangle,
  Ban,
  CalendarCheck,
  Check,
  CheckCircle2,
  CircleDollarSign,
  Clock,
  Dumbbell,
  Euro,
  ExternalLink,
  Loader2,
  MoreHorizontal,
  MoveRight,
  Trash2,
  XCircle,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type MouseEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { CalendarSlot, SessionParticipant, Uuid } from '@/api/types'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { MoneyText } from '@/components/app/MoneyText'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Hint } from '@/components/ui/tooltip'
import { cn } from '@/lib/cn'
import { alertCount, alertSummary, useSessionAlerts } from '@/features/alerts/alerts'
import { SessionAlertMarker } from '@/features/alerts/AlertMarker'
import { addDays, formatDay, formatTime, toLocalDate } from '@/lib/dates'
import { useLocale } from '@/i18n'
import { BATCH_WINDOW_STEP, batchIntervals, batchStart, type BatchSlots } from './domain/batch'
import { canReschedule, sessionStatusLabel } from './domain/status'
import { completionEffects } from './domain/completion'
import {
  clockLabel,
  hourBounds,
  layoutColumn,
  slotStarts,
  type HourBounds,
  type Placed,
} from './domain/layout'
import { sameDay, touchesDay } from './domain/period'
import { HATCH, slotTitle, statusTone, useBlockLabel } from './slot'
import { useMovedMessage } from './feedback'
import { timeRange } from './format'
import { AccountingLabel, CompactPackageBadge } from './SessionCard'
import { slotPeople, useSessionActions, type AgendaLookups } from './useAgenda'
import { useDragReschedule, type DragState } from './useDragReschedule'

/** Compact scale so a working day fits on a desktop screen; the batch planner keeps its own. */
export const HOUR_HEIGHT = 64
const BATCH_HOUR_HEIGHT = 60
const GUTTER = 48
const MIN_HEIGHT = 24

const px = (minutes: number, hourHeight = HOUR_HEIGHT) => (minutes / 60) * hourHeight

/** Re-renders every minute (current-time line). */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date())
    }, 60_000)
    return () => {
      window.clearInterval(timer)
    }
  }, [])
  return now
}

function useBatchTouchScroll() {
  const gesture = useRef<{
    id: number
    x: number
    y: number
    time: number
    startX: number
    startY: number
    moved: boolean
    vx: number
    vy: number
  } | null>(null)
  const suppressClick = useRef(false)
  const animation = useRef<number | null>(null)

  useEffect(() => () => {
    if (animation.current !== null) cancelAnimationFrame(animation.current)
  }, [])

  const scroll = (element: HTMLElement, dx: number, dy: number) => {
    const before = element.scrollTop
    element.scrollBy(dx, dy)
    const remaining = dy - (element.scrollTop - before)
    if ((dy < 0 && element.scrollTop === 0) ||
        (dy > 0 && element.scrollTop + element.clientHeight >= element.scrollHeight - 1)) {
      window.scrollBy(0, remaining)
    }
  }

  return {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      if (event.pointerType !== 'touch' || !event.isPrimary) return
      if (animation.current !== null) cancelAnimationFrame(animation.current)
      animation.current = null
      suppressClick.current = false
      gesture.current = {
        id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp,
        startX: event.clientX, startY: event.clientY, moved: false, vx: 0, vy: 0,
      }
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      const current = gesture.current
      if (current?.id !== event.pointerId) return
      if (!current.moved && Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 6) return
      if (!current.moved) event.currentTarget.setPointerCapture(event.pointerId)
      current.moved = true
      const dx = current.x - event.clientX
      const dy = current.y - event.clientY
      const elapsed = Math.max(1, event.timeStamp - current.time)
      current.vx = dx / elapsed
      current.vy = dy / elapsed
      current.x = event.clientX
      current.y = event.clientY
      current.time = event.timeStamp
      scroll(event.currentTarget, dx, dy)
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
      const current = gesture.current
      if (current?.id !== event.pointerId) return
      gesture.current = null
      if (!current.moved) return
      suppressClick.current = true
      window.setTimeout(() => { suppressClick.current = false }, 0)
      if (event.timeStamp - current.time > 80) return
      const element = event.currentTarget
      let { vx, vy } = current
      let previous: number | null = null
      const tick = (time: number) => {
        if (previous !== null) {
          const elapsed = Math.min(time - previous, 32)
          scroll(element, vx * elapsed, vy * elapsed)
          const friction = Math.pow(0.92, elapsed / 16)
          vx *= friction
          vy *= friction
        }
        previous = time
        if (Math.hypot(vx, vy) > 0.02) animation.current = requestAnimationFrame(tick)
        else animation.current = null
      }
      animation.current = requestAnimationFrame(tick)
    },
    onPointerCancel: () => { gesture.current = null },
    onClickCapture: (event: MouseEvent<HTMLDivElement>) => {
      if (!suppressClick.current) return
      suppressClick.current = false
      event.preventDefault()
      event.stopPropagation()
    },
  }
}

interface WeekGridProps {
  days: Date[]
  sessions: CalendarSlot[]
  blocks: CalendarSlot[]
  /** Every slot of the period, filters ignored: what a drag-and-drop would overlap. */
  busy: CalendarSlot[]
  lookups: AgendaLookups
  conflicts: Set<Uuid>
  onOpenSession: (id: Uuid) => void
  onOpenBlock: (id: Uuid) => void
  onCreateAt: (start: string) => void
  batch?: BatchSlots
  onMove: (id: Uuid) => void
  /** Compact, horizontally scrollable columns for mobile batch planning. */
  compactBatch?: boolean
  batchAnchor?: string
  onBatchShift?: (direction: -1 | 1) => void
}

/**
 * Desktop time grid (Settimana: Mon–Fri plus Sat/Sun with items; Giorno: one column). Hours
 * 07–21 extended to the items, events by start/duration with side-by-side lanes, empty
 * 30-minute cells create an appointment there, current-time line on today. PLANNED and
 * PROVISIONAL blocks can be dragged to another 30-minute start.
 */
export function WeekGrid({
  days,
  sessions,
  blocks,
  busy,
  lookups,
  conflicts,
  onOpenSession,
  onOpenBlock,
  onCreateAt,
  batch,
  onMove,
  compactBatch = false,
  batchAnchor,
  onBatchShift,
}: WeekGridProps) {
  const { t } = useTranslation(['agenda', 'common'])
  const locale = useLocale()
  const compactHeader = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const initialized = useRef(false)
  const pendingShift = useRef<{ first: string; anchor: string; left: number } | null>(null)
  const batchTouchScroll = useBatchTouchScroll()
  const now = useNow()
  const timedBlocks = blocks.filter((b) => !b.allDay)
  const allDayBlocks = blocks.filter((b) => b.allDay)
  const hourHeight = batch ? BATCH_HOUR_HEIGHT : HOUR_HEIGHT
  const bounds = hourBounds(days, [...sessions, ...timedBlocks, ...batchIntervals(batch)])
  const height = (bounds.last + 1 - bounds.first) * hourHeight
  const hours = Array.from({ length: bounds.last + 1 - bounds.first }, (_, i) => bounds.first + i)
  const dayLayouts = days.map((day) => ({
    day,
    placed: layoutColumn(
      day,
      [...timedBlocks, ...sessions.filter((s) =>
        compactBatch ? touchesDay(s, day) : s.start.startsWith(toLocalDate(day)),
      )],
      bounds,
      ((MIN_HEIGHT + 2) / hourHeight) * 60,
    ),
  }))
  const columns: CSSProperties = {
    gridTemplateColumns: compactBatch ? `40px repeat(${days.length}, minmax(calc((100% - 40px) / 4), 1fr))` : [
      `${GUTTER}px`,
      ...dayLayouts.map(
        ({ placed }) => batchAnchor
          ? `minmax(max(${Math.max(9, ...placed.map(({ lanes }) => lanes * 8))}rem, (100% - ${GUTTER}px) / 7), 1fr)`
          : `minmax(${Math.max(9, ...placed.map(({ lanes }) => lanes * 8))}rem, 1fr)`,
      ),
    ].join(' '),
  }
  const hasAllDay = days.some((day) => allDayBlocks.some((b) => touchesDay(b, day)))
  const weekday = (day: Date) =>
    t(`common:weekdaysShort.${String(((day.getDay() + 6) % 7) + 1) as '1'}`)
  const weekendGap = (index: number) => {
    const previous = days[index - 1]
    const current = days[index]
    return compactBatch && !!previous && !!current &&
      toLocalDate(addDays(previous, 1)) !== toLocalDate(current)
  }
  const dragging = useDragReschedule({ bounds, hourHeight, busy })
  const target = dragging.drag?.target
  const firstDay = days[0] ? toLocalDate(days[0]) : ''
  useLayoutEffect(() => {
    const element = scroller.current
    if (!element || !batchAnchor || !firstDay) return
    const pending = pendingShift.current
    if (pending && pending.first !== firstDay) {
      const anchor = element.querySelector<HTMLElement>(`[data-testid="grid-day"][data-date="${pending.anchor}"]`)
      if (anchor) element.scrollLeft += anchor.getBoundingClientRect().left - pending.left
      pendingShift.current = null
    } else if (!initialized.current) {
      const anchor = element.querySelector<HTMLElement>(`[data-testid="grid-day"][data-date="${batchAnchor}"]`)
      if (anchor) element.scrollLeft += anchor.getBoundingClientRect().left - element.getBoundingClientRect().left - (compactBatch ? 40 : GUTTER)
      initialized.current = true
    }
    if (compactHeader.current) compactHeader.current.scrollLeft = element.scrollLeft
  }, [firstDay, batchAnchor, compactBatch])
  const headers = (
    <>
      <div className={cn('sticky top-0 border-b bg-card', compactBatch ? 'z-20' : 'z-30')} aria-hidden="true" />
      {days.map((day, index) => {
        const isToday = sameDay(day, now)
        return (
          <div
            key={toLocalDate(day)}
            data-testid="grid-day-header"
            data-date={toLocalDate(day)}
            aria-label={batchAnchor ? formatDay(day, locale) : undefined}
            className={cn(
              'sticky top-0 flex items-baseline gap-1.5 border-b border-l bg-card px-3 py-2.5',
              compactBatch ? 'z-20' : 'z-30',
              compactBatch && 'justify-center gap-0.5 px-0.5',
              batchAnchor && 'flex-wrap',
              weekendGap(index) && 'border-l-2 border-l-destructive',
            )}
          >
            {weekendGap(index) && <span className="sr-only">{t('batch.skippedWeekend')}</span>}
            <span className={cn('text-sm font-medium', isToday ? 'text-success' : 'text-muted-foreground')}>
              {weekday(day)}
            </span>
            <span
              className={cn(
                'tabular grid min-w-7 place-items-center rounded-full px-1 text-base font-semibold',
                isToday && 'bg-success text-success-foreground',
              )}
              aria-current={isToday ? 'date' : undefined}
            >
              {day.getDate()}
            </span>
            {batchAnchor && (
              <span className="w-full text-center text-[0.625rem] text-muted-foreground">
                {new Intl.DateTimeFormat(locale, { month: 'short', year: '2-digit' }).format(day)}
              </span>
            )}
            {isToday && <span className="sr-only">{t('today')}</span>}
          </div>
        )
      })}
    </>
  )

  return (
    <div
      role="region"
      aria-label={t('grid.label')}
      data-testid="week-grid"
      className="relative"
    >
      {compactBatch && (
        <div
          ref={compactHeader}
          data-testid="batch-grid-header"
          className="sticky top-[calc(var(--app-banner-height,0px)+env(safe-area-inset-top)+3.5rem+var(--batch-list-height,0px))] z-30 overflow-hidden rounded-t-2xl border border-b-0 bg-card"
        >
          <div className="grid" style={columns}>{headers}</div>
        </div>
      )}
    <div
      ref={scroller}
      role={batchAnchor ? 'region' : undefined}
      tabIndex={batchAnchor ? 0 : undefined}
      aria-label={batchAnchor ? t('grid.label') : undefined}
      data-testid="week-grid-scroll"
      data-dragging={dragging.drag ? 'true' : undefined}
      className={cn(
        'relative overflow-auto rounded-2xl border bg-card shadow-card',
        compactBatch && 'max-h-[max(14rem,calc(100dvh-20rem))] rounded-t-none border-t-0 [touch-action:pinch-zoom]',
        !compactBatch && 'max-h-[max(28rem,calc(100dvh-15.5rem))] overflow-y-auto overscroll-contain',
        dragging.drag?.target && 'cursor-grabbing select-none',
      )}
      onScroll={(event) => {
        const element = event.currentTarget
        if (compactBatch && compactHeader.current) compactHeader.current.scrollLeft = element.scrollLeft
        if (!onBatchShift || !initialized.current || pendingShift.current) return
        const column = element.querySelector<HTMLElement>('[data-testid="grid-day"]')
        if (!column) return
        const width = column.getBoundingClientRect().width
        if (!width) return
        const direction = element.scrollLeft < width
          ? -1
          : element.scrollWidth - element.clientWidth - element.scrollLeft < width
            ? 1
            : 0
        if (!direction) return
        const anchorDay = days[direction === 1 ? BATCH_WINDOW_STEP : 0]
        if (!anchorDay) return
        const anchorKey = toLocalDate(anchorDay)
        const anchor = element.querySelector<HTMLElement>(`[data-testid="grid-day"][data-date="${anchorKey}"]`)
        if (!anchor) return
        pendingShift.current = { first: firstDay, anchor: anchorKey, left: anchor.getBoundingClientRect().left }
        onBatchShift(direction)
      }}
      {...(compactBatch ? batchTouchScroll : {})}
    >
      <p
        role="status"
        aria-live="polite"
        className={cn(
          'pointer-events-none sticky top-12 z-40 mx-auto -mb-9 flex h-9 w-max items-center gap-2 rounded-full border bg-card px-4 text-sm font-medium shadow-card',
          !target && 'sr-only',
        )}
        data-testid="drag-banner"
      >
        {target && dragging.drag && (
          <>
            <span className="tabular font-bold">
              {dropTime(target.minutes, dragging.drag.durationMinutes)}
            </span>
            <span>{t(`drag.${target.state}`)}</span>
            <span className="text-muted-foreground">{t('drag.cancelHint')}</span>
          </>
        )}
      </p>
      <div className="grid" style={columns}>
        {!compactBatch && headers}

        {/* All-day unavailability */}
        {hasAllDay && (
          <>
            <div className="border-b px-1 py-2 text-right text-[0.6875rem] leading-tight text-muted-foreground">
              {t('day.allDay')}
            </div>
            {days.map((day, index) => (
              <div key={toLocalDate(day)} className={cn(
                'space-y-1 border-b border-l p-1',
                weekendGap(index) && 'border-l-2 border-l-destructive',
              )}>
                {allDayBlocks
                  .filter((b) => touchesDay(b, day))
                  .map((block) => (
                    batch ? <span key={block.id} className="block truncate text-xs text-muted-foreground">{t('block.unavailable')}</span> : <BlockButton
                      key={block.id}
                      slot={block}
                      onOpen={() => {
                        onOpenBlock(block.id)
                      }}
                      className="min-h-8"
                    />
                  ))}
              </div>
            ))}
          </>
        )}

        {/* Time gutter */}
        <div className="relative" style={{ height }} aria-hidden="true">
          {hours.map((hour) => (
            <span
              key={hour}
              className="tabular absolute right-2 text-[0.6875rem] font-medium text-muted-foreground"
              style={{ top: px((hour - bounds.first) * 60, hourHeight) + 2 }}
            >
              {clockLabel(hour * 60)}
            </span>
          ))}
        </div>

        {/* Day columns */}
        {dayLayouts.map(({ day, placed }, index) => (
          <DayColumn
            key={toLocalDate(day)}
            day={day}
            now={now}
            bounds={bounds}
            height={height}
            hourHeight={hourHeight}
            placed={placed}
            lookups={lookups}
            conflicts={conflicts}
            onOpenSession={onOpenSession}
            onOpenBlock={onOpenBlock}
            onCreateAt={onCreateAt}
            batch={batch}
            compactBatch={compactBatch}
            weekendGap={weekendGap(index)}
            onMove={onMove}
            drag={dragging.drag}
            pendingId={dragging.pendingId}
            onDragStart={dragging.begin}
            didDrag={dragging.didDrag}
          />
        ))}
      </div>
    </div>
    </div>
  )
}

interface DayColumnProps extends Omit<WeekGridProps, 'days' | 'busy' | 'sessions' | 'blocks'> {
  placed: Placed<CalendarSlot>[]
  day: Date
  now: Date
  bounds: HourBounds
  height: number
  hourHeight: number
  drag: DragState | null
  pendingId: Uuid | null
  onDragStart: (event: PointerEvent<HTMLElement>, slot: CalendarSlot) => void
  didDrag: (event: MouseEvent, id: Uuid) => boolean
  weekendGap: boolean
}

const DROP_TONE = {
  free: 'border-success text-success',
  occupied: 'border-warning text-warning',
  unavailable: 'border-destructive text-destructive',
} as const

function dropTime(start: number, duration: number) {
  return `${clockLabel(start)} – ${clockLabel(start + duration)}`
}

/** Where the dragged block would land, tinted by what it would overlap. */
function DropPreview({ drag, bounds }: { drag: DragState; bounds: HourBounds }) {
  const { t } = useTranslation('agenda')
  const target = drag.target
  if (!target) return null
  return (
    <div
      aria-hidden="true"
      data-testid="drop-preview"
      data-state={target.state}
      className={cn(
        'pointer-events-none absolute inset-x-0.5 z-20 flex flex-col overflow-hidden rounded-lg border-2 border-dashed bg-card px-2 py-1 text-xs font-semibold shadow-card',
        DROP_TONE[target.state],
      )}
      style={{
        top: px(target.minutes - bounds.first * 60) + 1,
        height: Math.max(MIN_HEIGHT, px(drag.durationMinutes) - 2),
      }}
    >
      <span className="tabular font-bold">{dropTime(target.minutes, drag.durationMinutes)}</span>
      <span className="truncate font-medium">{t(`drag.${target.state}`)}</span>
    </div>
  )
}

function DayColumn({
  day,
  now,
  bounds,
  height,
  hourHeight,
  placed,
  lookups,
  conflicts,
  onOpenSession,
  onOpenBlock,
  onCreateAt,
  batch,
  compactBatch,
  weekendGap,
  onMove,
  drag,
  pendingId,
  onDragStart,
  didDrag,
}: DayColumnProps) {
  const { t } = useTranslation('agenda')
  const date = toLocalDate(day)
  const isToday = sameDay(day, now)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const showNow = isToday && nowMinutes >= bounds.first * 60 && nowMinutes < (bounds.last + 1) * 60
  return (
    <div
      className={cn(
        'relative border-l',
        isToday && 'bg-[color-mix(in_srgb,var(--success)_3%,var(--card))]',
        weekendGap && 'border-l-2 border-l-destructive',
      )}
      style={{ height }}
      data-testid="grid-day"
      data-date={date}
    >
      {slotStarts(bounds).map((minute) => {
        const label = clockLabel(minute)
        const start = `${date}T${label}`
        const coveredByDraft = batch?.rows.some((row) => row.start === batchStart(start))
        return (
          <button
            key={minute}
            type="button"
            tabIndex={batch && !coveredByDraft ? undefined : -1}
            aria-hidden={!batch || coveredByDraft ? true : undefined}
            aria-label={batch && !coveredByDraft ? t('batch.slot', { start }) : undefined}
            disabled={batch?.unavailable(start)}
            title={t('grid.slot', { time: label })}
            data-testid="grid-slot"
            data-start={start}
            onClick={() => {
              onCreateAt(start)
            }}
            className={cn(
              'absolute inset-x-0 block border-t outline-none transition-colors duration-150 hover:bg-accent/70',
              minute % 60 === 0 ? 'border-border' : 'border-dashed border-border/60',
              batch && 'focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:hover:bg-transparent',
            )}
            style={{ top: px(minute - bounds.first * 60, hourHeight), height: px(30, hourHeight) }}
          >
            {batch && <span className="block text-center text-[0.625rem] text-muted-foreground">{label}</span>}
          </button>
        )
      })}
      <div className="contents">
      {placed.map(({ item, top, height: span, lane, lanes }) => {
        const blockHeight = Math.max(MIN_HEIGHT, px(span, hourHeight) - 2)
        const style: CSSProperties = {
          top: px(top, hourHeight) + 1,
          height: blockHeight,
          left: `calc(${String((lane / lanes) * 100)}% + 2px)`,
          width: `calc(${String(100 / lanes)}% - 4px)`,
        }
        if (batch) {
          const names = item.type === 'SESSION' ? slotPeople(item, lookups).map((person) =>
            lookups.client(person.clientId)?.lastName ?? t('card.unknownClient'),
          ) : []
          const label = item.type === 'UNAVAILABILITY'
            ? t('block.unavailable')
            : names.length ? names.join(', ') : t('card.noClient')
          return (
            <div
              key={item.id}
              data-testid="batch-busy"
              title={label}
              style={style}
              className="pointer-events-none absolute z-10 overflow-hidden rounded border bg-muted px-1 py-0.5 text-xs font-medium"
            >
              {label}
            </div>
          )
        }
        return item.type === 'UNAVAILABILITY' ? (
          <BlockButton
            key={item.id}
            slot={item}
            style={style}
            className="absolute z-10"
            onOpen={() => {
              onOpenBlock(item.id)
            }}
          />
        ) : (
          <SessionBlock
            key={item.id}
            slot={item}
            style={style}
            blockHeight={blockHeight}
            lookups={lookups}
            conflict={conflicts.has(item.id)}
            onOpen={(event) => {
              if (!event || !didDrag(event, item.id)) onOpenSession(item.id)
            }}
            onMove={() => {
              onMove(item.id)
            }}
            dragged={drag?.id === item.id && drag.target !== null}
            saving={pendingId === item.id}
            onDragStart={(event) => {
              onDragStart(event, item)
            }}
          />
        )
      })}
      </div>
      {batch?.rows.filter((row) => row.start.startsWith(`${date}T`)).map((row) => {
        const time = formatTime(row.start)
        const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
        const top = px(minutes - bounds.first * 60, hourHeight)
        return (
          <div
            key={row.id}
            className="pointer-events-none absolute inset-x-0.5 z-20 rounded-lg border-2 border-dashed border-primary bg-primary/10 text-primary"
            style={{ top, height: Math.min(height - top, Math.max(MIN_HEIGHT, px(batch.duration, hourHeight))) }}
          >
            <button
              type="button"
              aria-pressed="true"
              aria-label={t('batch.slot', { start: row.start.slice(0, 16) })}
              className="pointer-events-auto flex max-w-full items-center gap-1 rounded bg-card px-2 py-1 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => onCreateAt(row.start)}
            >
              <Check className="size-3 shrink-0" aria-hidden="true" />
              {time}{!compactBatch && ` · ${t('batch.draft')}`}
            </button>
          </div>
        )
      })}
      {drag?.target?.day === date && <DropPreview drag={drag} bounds={bounds} />}
      {showNow && (
        <div
          role="img"
          aria-label={t('grid.now')}
          data-testid="now-line"
          className="pointer-events-none absolute inset-x-0 z-[1] h-0.5 bg-destructive"
          style={{ top: px(nowMinutes - bounds.first * 60, hourHeight) }}
        >
          <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-destructive" />
        </div>
      )}
    </div>
  )
}

function BlockButton({
  slot,
  onOpen,
  className,
  style,
}: {
  slot: CalendarSlot
  onOpen: () => void
  className?: string
  style?: CSSProperties
}) {
  const { t } = useTranslation('agenda')
  const label = useBlockLabel()(slot)
  const time = slot.allDay ? t('day.allDay') : timeRange(slot.start, slot.end)
  return (
    <button
      type="button"
      data-testid="unavailability-block"
      data-unavailability-id={slot.id}
      onClick={onOpen}
      title={`${time} · ${label}`}
      style={style}
      className={cn(
        'flex w-full items-start gap-1.5 overflow-hidden rounded-lg border border-dashed border-input bg-card px-2 py-1 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring',
        HATCH,
        className,
      )}
    >
      <Ban className="mt-0.5 size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span
        className={cn(
          'min-w-0',
          typeof style?.height === 'number' && style.height < 38 && 'flex items-baseline gap-1',
        )}
      >
        {slot.allDay ? (
          <span className="sr-only">{`${time} · `}</span>
        ) : (
          <span className="tabular block shrink-0 font-semibold text-muted-foreground">{time}</span>
        )}
        <span className="block truncate font-medium">{label}</span>
      </span>
    </button>
  )
}

function GridBilling({
  participant,
  lookups,
  roomy,
  name,
  disabled,
  onToggle,
}: {
  participant: SessionParticipant
  lookups: AgendaLookups
  roomy: boolean
  name: string
  disabled: boolean
  onToggle?: () => void
}) {
  const { t } = useTranslation('agenda')
  if (participant.packageId)
    return <CompactPackageBadge dense {...lookups.packageBalance(participant.packageId)} />
  return (
    <span className="inline-flex items-center gap-1">
      <MoneyText cents={participant.priceCents} peek={false} className="font-medium" />
      {onToggle && (
        <Hint label={t(participant.paid ? 'card.paidHelpOn' : 'card.paidHelpOff', { name })}>
          <button
            type="button"
            aria-label={t('card.paid', { name })}
            aria-pressed={participant.paid}
            disabled={disabled}
            onClick={onToggle}
            className={cn(
              'relative z-20 hidden size-4 place-items-center rounded-full outline-none before:absolute before:-inset-0.5 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 @min-[10rem]:grid',
              roomy && 'grid',
              participant.paid
                ? 'bg-success text-success-foreground'
                : 'border-[1.5px] border-warning text-warning',
            )}
          >
            {participant.paid ? (
              <Check className="size-2.5" aria-hidden="true" />
            ) : (
              <Euro className="size-2.5" aria-hidden="true" />
            )}
          </button>
        </Hint>
      )}
      <AccountingLabel
        black={participant.black}
        size="sm"
        className={cn('relative z-20', !roomy && 'hidden @min-[10rem]:inline-flex')}
      />
    </span>
  )
}

function SessionBlock({
  slot,
  style,
  lookups,
  conflict,
  blockHeight,
  onOpen,
  onMove,
  dragged,
  saving,
  onDragStart,
}: {
  slot: CalendarSlot
  style: CSSProperties
  blockHeight: number
  lookups: AgendaLookups
  conflict: boolean
  onOpen: (event?: MouseEvent) => void
  onMove: () => void
  /** Hide the original while a destination preview is visible. */
  dragged: boolean
  /** Its drop is being saved. */
  saving: boolean
  onDragStart: (event: PointerEvent<HTMLElement>) => void
}) {
  const { t } = useTranslation('agenda')
  const actions = useSessionActions()
  const moved = useMovedMessage(slot.id, slot.start)
  const [deleting, setDeleting] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const status = slot.status ?? 'PLANNED'
  const people = slotPeople(slot, lookups)
  const alerts = useSessionAlerts(slot.id)
  const names = people.map((p) => p.name).join(', ')
  const title = slotTitle(slot, lookups)
  const time = timeRange(slot.start, slot.end)
  const participants = slot.participants ?? []
  const directPayers = participants.filter((p) => p.packageId === null)
  // Header (22px), borders/padding (6px), then complete 18px rows. Never paint a half row.
  const rows = Math.max(0, Math.floor((blockHeight - 28) / 18))
  const showNotes = blockHeight >= 28 + Math.max(people.length, 1) * 18 + 16
  const roomy = blockHeight >= 50 + Math.max(people.length, 1) * 38 + (slot.notes ? 16 : 0)
  // Too short for participant rows: the client is more useful than the service name.
  const headline = rows === 0 ? names || title : title
  const label = [
    time,
    title,
    names || t('card.noClient'),
    sessionStatusLabel(status),
    conflict ? t('card.conflict') : '',
    alertCount(alerts) ? alertSummary(alerts, t) : '',
    slot.notes,
  ]
    .filter(Boolean)
    .join(' · ')

  const busy = actions.isPending || saving
  const movable = canReschedule(status) && !busy
  const complete = () => {
    void actions.run({
      type: 'complete',
      id: slot.id,
      start: slot.start,
      participants: slot.participants,
    })
  }

  return (
    <div className={cn('@container absolute', actions.feedback || moved ? 'z-30' : 'z-10', dragged && 'invisible')} style={style}>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            data-testid="session-block"
            data-session-id={slot.id}
            data-status={status}
            data-start={slot.start.slice(0, 16)}
            aria-busy={busy || undefined}
            className={cn(
              'relative flex h-full w-full flex-col overflow-hidden rounded-lg border px-1.5 py-0.5 text-left text-xs leading-tight shadow-xs transition-shadow duration-150 hover:shadow-card',
              statusTone(slot),
              moved && 'agenda-moved',
              slot.courseId && 'border-l-[3px] border-l-info-soft',
              status === 'NO_SHOW' && 'text-muted-foreground',
            )}
          >
            <button
              type="button"
              aria-label={label}
              title={label}
              onClick={onOpen}
              onPointerDown={movable ? onDragStart : undefined}
              className={cn(
                'absolute inset-0 z-10 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                movable && 'select-none cursor-grab active:cursor-grabbing',
              )}
            />
            {canReschedule(status) && (
              <span className="absolute top-px right-[25px] z-20 flex">
                {status === 'PLANNED' && (
                  <Hint label={[t('card.complete'), completionEffects(participants, lookups.packages)].filter(Boolean).join(' · ')}>
                    <button
                      type="button"
                      aria-label={t('card.complete')}
                      disabled={busy}
                      onClick={complete}
                      className="grid size-6 place-items-center rounded-md text-success outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                    >
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                    </button>
                  </Hint>
                )}
                <Hint label={t('detail.actions.cancel')}>
                  <button
                    type="button"
                    aria-label={t('detail.actions.cancel')}
                    disabled={busy}
                    onClick={() => setConfirmCancel(true)}
                    className="grid size-6 place-items-center rounded-md text-destructive outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  >
                    <XCircle className="size-4" aria-hidden="true" />
                  </button>
                </Hint>
              </span>
            )}
            <span className={cn(
              'flex h-[22px] w-full shrink-0 items-center gap-1',
              status === 'PLANNED' ? 'pr-[4.5rem]' : canReschedule(status) ? 'pr-12' : 'pr-5',
            )}>
              <span className="tabular shrink-0 font-bold">
                {formatTime(slot.start)}
                <span
                  className={cn(
                    'sr-only @min-[12rem]:not-sr-only',
                    roomy && '@min-[9rem]:not-sr-only',
                  )}
                >{` – ${formatTime(slot.end)}`}</span>
              </span>
              {headline && (
                <span
                  className={cn(
                    'truncate font-medium',
                    rows === 0 && names ? 'font-semibold text-foreground' : 'text-muted-foreground',
                    roomy && '@max-[14rem]:hidden',
                  )}
                  title={headline}
                >
                  {headline}
                </span>
              )}
              <span className="ml-auto flex items-center gap-0.5">
                {busy && <Loader2 className="size-3 motion-safe:animate-spin" aria-hidden="true" />}
                <SessionAlertMarker sessionId={slot.id} alerts={alerts} lookups={lookups} size="sm" />
                {conflict && (
                  <StatusHint label={t('card.conflict')}>
                    <AlertTriangle className="size-3 text-warning" aria-hidden="true" />
                  </StatusHint>
                )}
                {slot.courseId && (
                  <StatusHint label={t('grid.course')}>
                    <Dumbbell className="size-3 text-info-soft" aria-hidden="true" />
                  </StatusHint>
                )}
                {status === 'COMPLETED' && (
                  <StatusHint label={t('card.completed')}>
                    <CheckCircle2 className="size-3.5 fill-success text-card" aria-hidden="true" />
                  </StatusHint>
                )}
                {status === 'PROVISIONAL' && (
                  <StatusHint label={sessionStatusLabel(status)}>
                    <Clock className="size-3 text-warning" aria-hidden="true" />
                  </StatusHint>
                )}
              </span>
            </span>
            {title && roomy && (
              <span className="mb-1 hidden h-[18px] w-full shrink-0 truncate font-medium text-muted-foreground @max-[14rem]:block">
                {title}
              </span>
            )}
            {people.map(({ name, participant, clientId }, index) => (
              <span
                key={clientId}
                className={cn(
                  'flex h-[18px] w-full shrink-0 items-center gap-1.5 border-t border-border/50',
                  roomy &&
                    '@max-[14rem]:h-[38px] @max-[14rem]:flex-col @max-[14rem]:items-start @max-[14rem]:justify-center @max-[14rem]:gap-0.5',
                  index >= rows && 'sr-only',
                )}
              >
                <span
                  title={name}
                  className={cn(
                    'min-w-0 flex-1 truncate font-semibold @min-[26rem]:flex-initial',
                    roomy &&
                      '@max-[14rem]:w-full @max-[14rem]:flex-none @max-[14rem]:text-[0.8125rem]',
                    status === 'NO_SHOW' && 'line-through',
                  )}
                >
                  {name}
                </span>
                {index === rows - 1 && people.length > rows && (
                  <span aria-hidden="true" className="shrink-0 text-muted-foreground">
                    +{people.length - rows}
                  </span>
                )}
                {participant && (
                  <span data-testid="block-payment" className="shrink-0">
                    <GridBilling
                      participant={participant}
                      lookups={lookups}
                      roomy={roomy}
                      name={name}
                      disabled={busy}
                      onToggle={
                        index < rows
                          ? () => {
                              void actions.run({ type: 'paid', id: slot.id, participant })
                            }
                          : undefined
                      }
                    />
                  </span>
                )}
              </span>
            ))}
            {!people.length && (
              <span className={cn('truncate text-warning', !rows && 'sr-only')}>
                {t('card.noClient')}
              </span>
            )}
            {slot.notes && (
              <span
                className={cn(
                  'w-full shrink-0 truncate text-muted-foreground',
                  !showNotes && 'sr-only',
                )}
              >
                {slot.notes}
              </span>
            )}
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="min-w-48">{menuItems(ContextMenuItem)}</ContextMenuContent>
      </ContextMenu>
      <DropdownMenu>
        <Hint label={t('grid.more')}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t('grid.actions', { time, name: names || title })}
            className="absolute top-px right-px z-20 grid size-6 place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MoreHorizontal aria-hidden="true" className="size-4" />
          </button>
        </DropdownMenuTrigger>
        </Hint>
        <DropdownMenuContent align="end" className="min-w-48">
          {menuItems(DropdownMenuItem)}
        </DropdownMenuContent>
      </DropdownMenu>
      <div role="status">
        {(actions.feedback || moved) && (
          <p className="agenda-result pointer-events-none absolute inset-x-0 top-full rounded-md border bg-card px-1.5 py-1 text-xs shadow-card">
            {actions.feedback || moved}
          </p>
        )}
      </div>
      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title={t('detail.confirm.CANCELLED.title')}
        description={t('detail.confirm.otherMessage')}
        confirmLabel={t('detail.confirm.CANCELLED.action')}
        cancelLabel={t('detail.confirm.back')}
        destructive
        onConfirm={() => {
          setConfirmCancel(false)
          void actions.run({ type: 'status', id: slot.id, status: 'CANCELLED' })
        }}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t('detail.delete.title')}
        description={
          status === 'COMPLETED'
            ? t('detail.delete.completedMessage')
            : t('detail.delete.otherMessage')
        }
        confirmLabel={t('detail.delete.confirm')}
        destructive
        onConfirm={() => {
          setDeleting(false)
          void actions.run({ type: 'delete', id: slot.id })
        }}
      />
    </div>
  )

  function menuItems(Item: typeof ContextMenuItem) {
    return (
      <>
        <Item onSelect={() => onOpen()}>
          <ExternalLink aria-hidden="true" />
          {t('menu.open')}
        </Item>
        {status === 'PLANNED' && (
          <Item
            disabled={actions.isPending}
            title={completionEffects(participants, lookups.packages)}
            onSelect={complete}
          >
            <CheckCircle2 aria-hidden="true" />
            {t('menu.complete')}
          </Item>
        )}
        {status === 'PROVISIONAL' && (
          <Item
            disabled={actions.isPending}
            onSelect={() => {
              void actions.run({ type: 'status', id: slot.id, status: 'PLANNED' })
            }}
          >
            <CalendarCheck aria-hidden="true" />
            {t('menu.confirm')}
          </Item>
        )}
        {directPayers.map((participant) => (
          <Item
            key={participant.id}
            disabled={actions.isPending}
            onSelect={() => {
              void actions.run({ type: 'paid', id: slot.id, participant })
            }}
          >
            <CircleDollarSign aria-hidden="true" />
            {participant.paid ? t('menu.markUnpaid') : t('menu.markPaid')}
            {directPayers.length > 1 && ` · ${lookups.clientName(participant.clientId)}`}
          </Item>
        ))}
        {canReschedule(status) && (
          <Item onSelect={onMove}>
            <MoveRight aria-hidden="true" />
            {t('menu.move')}
          </Item>
        )}
        <Item
          variant="destructive"
          disabled={actions.isPending}
          onSelect={() => {
            setDeleting(true)
          }}
        >
          <Trash2 aria-hidden="true" />
          {t('menu.delete')}
        </Item>
      </>
    )
  }
}

/** Small status glyph of a grid block, raised above the open overlay so it can be hovered. */
function StatusHint({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Hint label={label}>
      <span className="relative z-20 inline-flex">{children}</span>
    </Hint>
  )
}
