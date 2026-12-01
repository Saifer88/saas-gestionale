import {
  AlertTriangle,
  Ban,
  CalendarCheck,
  Check,
  CheckCircle2,
  CircleDollarSign,
  Clock,
  Contrast,
  Dumbbell,
  Euro,
  ExternalLink,
  GripVertical,
  Layers,
  Loader2,
  MoveRight,
  Trash2,
} from 'lucide-react'
import { useEffect, useState, type CSSProperties, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { CalendarSlot, Uuid } from '@/api/types'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { MoneyText } from '@/components/app/MoneyText'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { cn } from '@/lib/cn'
import { toLocalDate } from '@/lib/dates'
import { canReschedule, sessionStatusLabel } from './domain/status'
import {
  clockLabel,
  hourBounds,
  layoutColumn,
  minutesOf,
  slotStarts,
  type HourBounds,
} from './domain/layout'
import { sameDay, touchesDay } from './domain/period'
import { sessionPayment } from './domain/participantPayment'
import { directBlack, HATCH, slotTitle, statusTone, useBlockLabel } from './slot'
import { timeRange } from './format'
import { slotPeople, useSessionActions, type AgendaLookups } from './useAgenda'
import { targetStart, useDragReschedule, type DragState } from './useDragReschedule'

/** Plan "Agenda UX": 56px per hour, 60px time gutter. */
export const HOUR_HEIGHT = 56
const GUTTER = 60
const MIN_BLOCK = 24

const px = (minutes: number) => (minutes / 60) * HOUR_HEIGHT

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
  onMove: (id: Uuid) => void
}

/**
 * Desktop time grid (Settimana: Mon–Fri plus Sat/Sun with items; Giorno: one column). Hours
 * 07–21 extended to the items, events by start/duration with side-by-side lanes, empty
 * 30-minute cells create an appointment there, current-time line on today. PLANNED and
 * PROVISIONAL blocks can be dragged by their handle to another 30-minute start.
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
  onMove,
}: WeekGridProps) {
  const { t } = useTranslation(['agenda', 'common'])
  const now = useNow()
  const timedBlocks = blocks.filter((b) => !b.allDay)
  const allDayBlocks = blocks.filter((b) => b.allDay)
  const bounds = hourBounds(days, [...sessions, ...timedBlocks])
  const height = (bounds.last + 1 - bounds.first) * HOUR_HEIGHT
  const hours = Array.from({ length: bounds.last + 1 - bounds.first }, (_, i) => bounds.first + i)
  const columns: CSSProperties = {
    gridTemplateColumns: `${String(GUTTER)}px repeat(${String(days.length)}, minmax(8.5rem, 1fr))`,
  }
  const hasAllDay = days.some((day) => allDayBlocks.some((b) => touchesDay(b, day)))
  const weekday = (day: Date) =>
    t(`common:weekdaysShort.${String(((day.getDay() + 6) % 7) + 1) as '1'}`)
  const dragging = useDragReschedule({ bounds, hourHeight: HOUR_HEIGHT, busy })

  return (
    <div
      role="region"
      aria-label={t('grid.label')}
      data-testid="week-grid"
      data-dragging={dragging.drag ? 'true' : undefined}
      className={cn(
        'relative max-h-[max(28rem,calc(100dvh-15.5rem))] overflow-auto overscroll-contain rounded-2xl border bg-card shadow-card',
        dragging.drag && 'select-none',
      )}
    >
      <p
        role="status"
        aria-live="polite"
        className={cn(
          'pointer-events-none sticky top-12 z-40 mx-auto -mb-9 flex h-9 w-max items-center gap-2 rounded-full border bg-card px-4 text-sm font-medium shadow-card transition-opacity duration-150',
          dragging.drag?.target ? 'opacity-100' : 'sr-only opacity-0',
        )}
        data-testid="drag-banner"
      >
        {dragging.drag?.target && (
          <>
            {t('drag.active')}
            <span className="text-muted-foreground">{t('drag.cancelHint')}</span>
          </>
        )}
      </p>
      <div className="grid" style={columns}>
        {/* Day headers */}
        <div className="sticky top-0 z-30 border-b bg-card" aria-hidden="true" />
        {days.map((day) => {
          const isToday = sameDay(day, now)
          return (
            <div
              key={toLocalDate(day)}
              data-testid="grid-day-header"
              data-date={toLocalDate(day)}
              className="sticky top-0 z-30 flex items-baseline gap-1.5 border-b border-l bg-card px-3 py-2.5"
            >
              <span
                className={cn(
                  'text-sm font-medium',
                  isToday ? 'text-success' : 'text-muted-foreground',
                )}
              >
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
              {isToday && <span className="sr-only">{t('today')}</span>}
            </div>
          )
        })}

        {/* All-day unavailability */}
        {hasAllDay && (
          <>
            <div className="border-b px-1 py-2 text-right text-[0.6875rem] leading-tight text-muted-foreground">
              {t('day.allDay')}
            </div>
            {days.map((day) => (
              <div key={toLocalDate(day)} className="space-y-1 border-b border-l p-1">
                {allDayBlocks
                  .filter((b) => touchesDay(b, day))
                  .map((block) => (
                    <BlockButton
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
              style={{ top: px((hour - bounds.first) * 60) + 2 }}
            >
              {clockLabel(hour * 60)}
            </span>
          ))}
        </div>

        {/* Day columns */}
        {days.map((day) => (
          <DayColumn
            key={toLocalDate(day)}
            day={day}
            now={now}
            bounds={bounds}
            height={height}
            sessions={sessions.filter((s) => s.start.startsWith(toLocalDate(day)))}
            blocks={timedBlocks.filter((b) => touchesDay(b, day))}
            lookups={lookups}
            conflicts={conflicts}
            onOpenSession={onOpenSession}
            onOpenBlock={onOpenBlock}
            onCreateAt={onCreateAt}
            onMove={onMove}
            drag={dragging.drag}
            pendingId={dragging.pendingId}
            onDragStart={dragging.begin}
          />
        ))}
      </div>
    </div>
  )
}

interface DayColumnProps extends Omit<WeekGridProps, 'days' | 'busy'> {
  day: Date
  now: Date
  bounds: HourBounds
  height: number
  drag: DragState | null
  pendingId: Uuid | null
  onDragStart: (event: PointerEvent<HTMLElement>, slot: CalendarSlot) => void
}

const DROP_TONE = {
  free: 'border-success bg-success/10 text-success',
  occupied: 'border-warning bg-warning/10 text-warning',
  unavailable: 'border-destructive bg-destructive/10 text-destructive',
} as const

/** Where the dragged block would land, tinted by what it would overlap. */
function DropPreview({ drag, bounds }: { drag: DragState; bounds: HourBounds }) {
  const { t } = useTranslation('agenda')
  const target = drag.target
  if (!target) return null
  const start = targetStart(target)
  const end = clockLabel(target.minutes + drag.durationMinutes)
  return (
    <div
      aria-hidden="true"
      data-testid="drop-preview"
      data-state={target.state}
      className={cn(
        'pointer-events-none absolute inset-x-0.5 z-20 flex flex-col overflow-hidden rounded-lg border-2 border-dashed px-2 py-1 text-xs font-semibold',
        DROP_TONE[target.state],
        target.state === 'unavailable' && HATCH,
      )}
      style={{
        top: px(target.minutes - bounds.first * 60) + 1,
        height: Math.max(px(drag.durationMinutes) - 2, MIN_BLOCK),
      }}
    >
      <span className="tabular">{`${start.slice(11, 16)} – ${end}`}</span>
      <span className="truncate font-medium">{t(`drag.${target.state}`)}</span>
    </div>
  )
}

function DayColumn({
  day,
  now,
  bounds,
  height,
  sessions,
  blocks,
  lookups,
  conflicts,
  onOpenSession,
  onOpenBlock,
  onCreateAt,
  onMove,
  drag,
  pendingId,
  onDragStart,
}: DayColumnProps) {
  const { t } = useTranslation('agenda')
  const date = toLocalDate(day)
  const placed = layoutColumn(day, [...blocks, ...sessions], bounds)
  const isToday = sameDay(day, now)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const showNow = isToday && nowMinutes >= bounds.first * 60 && nowMinutes < (bounds.last + 1) * 60
  return (
    <div
      className={cn(
        'relative border-l',
        isToday && 'bg-[color-mix(in_srgb,var(--success)_3%,var(--card))]',
      )}
      style={{ height }}
      data-testid="grid-day"
      data-date={date}
    >
      {slotStarts(bounds).map((minute) => {
        const label = clockLabel(minute)
        return (
          <button
            key={minute}
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            title={t('grid.slot', { time: label })}
            data-testid="grid-slot"
            data-start={`${date}T${label}`}
            onClick={() => {
              onCreateAt(`${date}T${label}`)
            }}
            className={cn(
              'absolute inset-x-0 block border-t outline-none transition-colors duration-150 hover:bg-accent/70',
              minute % 60 === 0 ? 'border-border' : 'border-dashed border-border/60',
            )}
            style={{ top: px(minute - bounds.first * 60), height: px(30) }}
          />
        )
      })}
      {placed.map(({ item, top, height: span, lane, lanes }) => {
        const style: CSSProperties = {
          top: px(top) + 1,
          height: Math.max(px(span) - 2, MIN_BLOCK),
          left: `calc(${String((lane / lanes) * 100)}% + 2px)`,
          width: `calc(${String(100 / lanes)}% - 4px)`,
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
            narrow={lanes > 1}
            lookups={lookups}
            conflict={conflicts.has(item.id)}
            onOpen={() => {
              onOpenSession(item.id)
            }}
            onMove={() => {
              onMove(item.id)
            }}
            dragged={drag?.id === item.id}
            saving={pendingId === item.id}
            onDragStart={(event) => {
              onDragStart(event, item)
            }}
          />
        )
      })}
      {drag?.target?.day === date && <DropPreview drag={drag} bounds={bounds} />}
      {showNow && (
        <div
          role="img"
          aria-label={t('grid.now')}
          data-testid="now-line"
          className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-destructive"
          style={{ top: px(nowMinutes - bounds.first * 60) }}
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
      <span className="min-w-0">
        {slot.allDay ? (
          <span className="sr-only">{`${time} · `}</span>
        ) : (
          <span className="tabular block font-semibold text-muted-foreground">{time}</span>
        )}
        <span className="block truncate font-medium">{label}</span>
      </span>
    </button>
  )
}

/**
 * Compact grid block: time, names, status icons and (when tall enough) read-only payment
 * badges: direct price, "Pagato"/"Da pagare", "Nero"/"Bianco". Click opens the detail; right
 * click (or the context-menu key) offers Apri / Completa / Conferma / Segna come pagato
 * (exactly one direct payer) / Imposta Nero-Bianco / Sposta / Elimina.
 */
function SessionBlock({
  slot,
  style,
  lookups,
  conflict,
  narrow,
  onOpen,
  onMove,
  dragged,
  saving,
  onDragStart,
}: {
  slot: CalendarSlot
  style: CSSProperties
  /** Shares the column with overlapping items: start time only. */
  narrow: boolean
  lookups: AgendaLookups
  conflict: boolean
  onOpen: () => void
  onMove: () => void
  /** Being dragged: dimmed in place while the preview follows the pointer. */
  dragged: boolean
  /** Its drop is being saved. */
  saving: boolean
  onDragStart: (event: PointerEvent<HTMLElement>) => void
}) {
  const { t } = useTranslation('agenda')
  const actions = useSessionActions()
  const [deleting, setDeleting] = useState(false)
  const status = slot.status ?? 'PLANNED'
  const people = slotPeople(slot, lookups)
  const names = people.map((p) => p.name).join(', ')
  const title = slotTitle(slot, lookups)
  const time = timeRange(slot.start, slot.end)
  const usesPackage = (slot.participants ?? []).some((p) => p.packageId !== null)
  const short = (style.height as number) < 44
  const participants = slot.participants ?? []
  const payment = slot.participants ? sessionPayment(participants) : null
  const black = slot.participants ? directBlack(participants) : null
  const directPayers = participants.filter((p) => p.packageId === null)
  const soleDirect = directPayers.length === 1 ? directPayers[0] : undefined
  const badges = !short && !narrow && payment !== null && participants.length > 0
  const label = [time, title, names, sessionStatusLabel(status), conflict ? t('card.conflict') : '']
    .filter(Boolean)
    .join(' · ')

  const busy = actions.isPending || saving
  const movable = canReschedule(status)

  return (
    <div
      className={cn('group absolute z-10 transition-opacity duration-150', dragged && 'opacity-40')}
      style={style}
    >
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <button
            type="button"
            data-testid="session-block"
            data-session-id={slot.id}
            data-status={status}
            data-start={slot.start.slice(0, 16)}
            aria-busy={busy || undefined}
            title={label}
            onClick={onOpen}
            className={cn(
              'flex h-full w-full flex-col overflow-hidden rounded-lg border px-2 py-1 text-left text-xs shadow-xs outline-none transition-[box-shadow,transform] duration-150 hover:shadow-card focus-visible:ring-2 focus-visible:ring-ring',
              statusTone(slot),
              slot.courseId && 'border-l-[3px] border-l-info-soft',
              status === 'NO_SHOW' && 'text-muted-foreground',
            )}
          >
            <span className="flex items-center gap-1">
              <span className="tabular truncate font-semibold whitespace-nowrap">
                {short || narrow ? clockLabel(minutesOf(slot.start)) : time}
                {(short || narrow) && (
                  <span className="sr-only">{` – ${clockLabel(minutesOf(slot.end))}`}</span>
                )}
              </span>
              <span className="ml-auto flex shrink-0 items-center gap-0.5">
                {busy && <Loader2 className="size-3 motion-safe:animate-spin" aria-hidden="true" />}
                {conflict && <AlertTriangle className="size-3 text-warning" aria-hidden="true" />}
                {slot.courseId && <Dumbbell className="size-3 text-info-soft" aria-hidden="true" />}
                {usesPackage && (
                  <Layers className="size-3 text-muted-foreground" aria-hidden="true" />
                )}
                {status === 'COMPLETED' && (
                  <CheckCircle2 className="size-3.5 fill-success text-card" aria-hidden="true" />
                )}
                {status === 'PROVISIONAL' && (
                  <Clock className="size-3 text-warning" aria-hidden="true" />
                )}
              </span>
            </span>
            <span
              className={cn(
                'truncate font-medium',
                status === 'NO_SHOW' && 'line-through',
                short && 'sr-only',
              )}
            >
              <span className="sr-only"> · </span>
              {names || t('card.noClient')}
            </span>
            {title && (
              <span className={cn('truncate text-muted-foreground', short && 'sr-only')}>
                <span className="sr-only"> · </span>
                {title}
              </span>
            )}
            {badges && (
              <span
                data-testid="block-payment"
                className="mt-0.5 flex flex-wrap items-center gap-1"
              >
                <span className="sr-only"> · </span>
                {payment.hasDirect && (
                  <MoneyText cents={payment.directCents} peek={false} className="font-medium" />
                )}
                <span
                  role="img"
                  aria-label={payment.allPaid ? t('card.paidLabel') : t('card.unpaidLabel')}
                  data-testid="block-paid"
                  data-paid={payment.allPaid}
                  className={cn(
                    'grid size-4 place-items-center rounded-full',
                    payment.allPaid
                      ? 'bg-success text-success-foreground'
                      : 'border-[1.5px] border-muted-foreground text-muted-foreground',
                  )}
                >
                  {payment.allPaid ? (
                    <Check className="size-2.5" strokeWidth={3.5} aria-hidden="true" />
                  ) : (
                    <Euro className="size-2.5" strokeWidth={2.5} aria-hidden="true" />
                  )}
                </span>
                {black !== null && (
                  <span
                    role="img"
                    aria-label={black ? t('card.accountingBlack') : t('card.accountingWhite')}
                    data-black={black}
                    className={cn(
                      'size-3.5 rounded-full border-[1.5px]',
                      black ? 'border-white/75 bg-[#111111]' : 'border-[#111111]/70 bg-white',
                    )}
                  />
                )}
              </span>
            )}
            <span className="sr-only">
              {' · '}
              {[sessionStatusLabel(status), conflict ? t('card.conflict') : '']
                .filter(Boolean)
                .join(' · ')}
            </span>
          </button>
        </ContextMenuTrigger>
        <ContextMenuContent className="min-w-48">
          <ContextMenuItem onSelect={onOpen}>
            <ExternalLink aria-hidden="true" />
            {t('menu.open')}
          </ContextMenuItem>
          {status === 'PLANNED' && (
            <ContextMenuItem
              disabled={actions.isPending}
              onSelect={() => {
                void actions.run({
                  type: 'complete',
                  id: slot.id,
                  start: slot.start,
                  participants: slot.participants,
                })
              }}
            >
              <CheckCircle2 aria-hidden="true" />
              {t('menu.complete')}
            </ContextMenuItem>
          )}
          {status === 'PROVISIONAL' && (
            <ContextMenuItem
              disabled={actions.isPending}
              onSelect={() => {
                void actions.run({ type: 'status', id: slot.id, status: 'PLANNED' })
              }}
            >
              <CalendarCheck aria-hidden="true" />
              {t('menu.confirm')}
            </ContextMenuItem>
          )}
          {soleDirect && (
            <ContextMenuItem
              disabled={actions.isPending}
              onSelect={() => {
                void actions.run({ type: 'paid', id: slot.id, participant: soleDirect })
              }}
            >
              <CircleDollarSign aria-hidden="true" />
              {soleDirect.paid ? t('menu.markUnpaid') : t('menu.markPaid')}
            </ContextMenuItem>
          )}
          {black !== null && (
            <ContextMenuItem
              disabled={actions.isPending}
              onSelect={() => {
                void actions.run({ type: 'black', id: slot.id, participants, black: !black })
              }}
            >
              <Contrast aria-hidden="true" />
              {black ? t('menu.setWhite') : t('menu.setBlack')}
            </ContextMenuItem>
          )}
          {canReschedule(status) && (
            <ContextMenuItem onSelect={onMove}>
              <MoveRight aria-hidden="true" />
              {t('menu.move')}
            </ContextMenuItem>
          )}
          <ContextMenuItem
            variant="destructive"
            disabled={actions.isPending}
            onSelect={() => {
              setDeleting(true)
            }}
          >
            <Trash2 aria-hidden="true" />
            {t('menu.delete')}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {movable && (
        // Mouse/pen only (aria-hidden, not focusable): keyboard and touch use "Sposta".
        <div
          aria-hidden="true"
          data-testid="drag-handle"
          title={t('drag.handle')}
          onPointerDown={onDragStart}
          className="absolute top-0.5 right-0.5 z-10 grid size-6 cursor-grab touch-none place-items-center rounded-md border bg-card/95 text-muted-foreground opacity-0 shadow-xs transition-opacity duration-150 group-hover:opacity-100 active:cursor-grabbing"
        >
          <GripVertical className="size-3.5" />
        </div>
      )}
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
}
