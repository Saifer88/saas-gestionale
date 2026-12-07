import { Ban, Plus } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { CalendarSlot, Uuid } from '@/api/types'
import { cn } from '@/lib/cn'
import { formatLongDay, toLocalDate } from '@/lib/dates'
import { batchIntervals, batchStart, type BatchSlots } from './domain/batch'
import { clockLabel, hourRows, slotStarts } from './domain/layout'
import { sameDay, touchesDay } from './domain/period'
import { timeRange } from './format'
import { SessionCard } from './SessionCard'
import { HATCH, useBlockLabel } from './slot'
import type { AgendaLookups } from './useAgenda'
import { useMobileDragReschedule } from './useMobileDragReschedule'

interface SharedProps {
  sessions: CalendarSlot[]
  blocks: CalendarSlot[]
  lookups: AgendaLookups
  conflicts: Set<Uuid>
  onOpenSession: (id: Uuid) => void
  onOpenBlock: (id: Uuid) => void
}

/** Tappable unavailability (opens its editor). */
export function UnavailabilityCard({
  slot,
  onOpen,
  className,
}: {
  slot: CalendarSlot
  onOpen: () => void
  className?: string
}) {
  const { t } = useTranslation('agenda')
  const label = useBlockLabel()(slot)
  const time = slot.allDay ? t('day.allDay') : timeRange(slot.start, slot.end)
  return (
    <button
      type="button"
      data-testid="unavailability-card"
      data-unavailability-id={slot.id}
      onClick={onOpen}
      className={cn(
        'pressable flex min-h-12 w-full items-center gap-3 rounded-2xl border border-dashed border-input px-3.5 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring',
        HATCH,
        className,
      )}
    >
      <Ban className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="tabular block text-sm font-semibold text-muted-foreground">{time}</span>
        <span className="block truncate text-[0.9375rem] font-medium">{label}</span>
      </span>
    </button>
  )
}

/**
 * Mobile "Giorno" (Swift `daySection` + `hourCell`): one row per hour 07–21 (extended to the
 * items), session cards starting in that hour, unavailability blocks, a dashed "+" for an
 * empty hour; all-day unavailability as a banner on top.
 */
export function DayView({
  day,
  sessions,
  blocks,
  lookups,
  conflicts,
  onOpenSession,
  onOpenBlock,
  onCreateAt,
  batch,
  busy,
  onMove,
}: SharedProps & {
  day: Date
  onCreateAt: (start: string) => void
  batch?: BatchSlots
  busy: readonly CalendarSlot[]
  onMove: (id: Uuid) => void
}) {
  const { t } = useTranslation('agenda')
  const date = toLocalDate(day)
  const allDay = blocks.filter((b) => b.allDay && touchesDay(b, day))
  const timed = blocks.filter((b) => !b.allDay)
  const rows = hourRows(day, sessions, timed, batchIntervals(batch))
  const dragging = useMobileDragReschedule(busy, 'day')
  return (
    <section aria-label={t('day.label')} data-testid="day-view" className="space-y-2">
      {dragging.active && (
        <div
          className="sticky top-16 z-40 flex items-center justify-between gap-2 rounded-xl border bg-card p-3 text-sm shadow-card"
          role="status"
        >
          <span>
            {dragging.target
              ? `${clockLabel(dragging.target.minutes)} · ${t(`drag.${dragging.target.state}`)}`
              : t('drag.mobileActive')}
          </span>
          <button type="button" className="font-semibold underline" onClick={dragging.cancel}>
            {t('drag.cancel')}
          </button>
        </div>
      )}
      {allDay.map((block) => (
        <div key={block.id} inert={!!batch}>
          <UnavailabilityCard
            slot={block}
            onOpen={() => {
              onOpenBlock(block.id)
            }}
          />
        </div>
      ))}
      <ol className="space-y-1.5">
        {rows.map((row) => {
          const label = clockLabel(row.hour * 60)
          const empty = row.sessions.length === 0 && row.blocks.length === 0
          return (
            <li
              key={row.hour}
              data-testid="hour-row"
              data-drag-date={date}
              data-hour={row.hour}
              className={cn('relative flex gap-2.5', dragging.active && 'min-h-24')}
            >
              {dragging.active && (
                <div
                  className="pointer-events-none absolute inset-0 z-30 flex flex-col"
                  aria-hidden="true"
                >
                  {[0, 30].map((half) => {
                    const minutes = row.hour * 60 + half
                    const selected = dragging.target?.minutes === minutes
                    return (
                      <div
                        key={half}
                        className={cn(
                          'flex flex-1 items-center rounded-lg border border-dashed px-2 text-sm font-semibold',
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-card',
                        )}
                      >
                        {clockLabel(minutes)}
                      </div>
                    )
                  })}
                </div>
              )}
              <span className="tabular w-11 shrink-0 pt-2.5 text-xs font-semibold text-muted-foreground">
                {label}
              </span>
              <div className="min-w-0 flex-1 space-y-1.5">
                {!empty && (
                  <div inert={!!batch} className="space-y-1.5">
                    {row.blocks.map((block) => (
                      <UnavailabilityCard
                        key={block.id}
                        slot={block}
                        onOpen={() => {
                          onOpenBlock(block.id)
                        }}
                      />
                    ))}
                    {row.sessions.map((slot) => (
                      <SessionCard
                        key={slot.id}
                        slot={slot}
                        lookups={lookups}
                        conflict={conflicts.has(slot.id)}
                        onOpen={() => {
                          onOpenSession(slot.id)
                        }}
                        onDragStart={dragging.begin}
                        onMove={() => onMove(slot.id)}
                        dragPending={dragging.pending}
                        didDrag={dragging.didDrag}
                      />
                    ))}
                  </div>
                )}
                {batch && (
                  <div className="flex flex-wrap gap-1.5">
                    {[...new Set([
                      label,
                      clockLabel(row.hour * 60 + 30),
                      ...batch.rows.filter((item) => item.start.slice(0, 13) === `${date}T${label.slice(0, 2)}`)
                        .map((item) => item.start.slice(11, 16)),
                    ])].sort().map((time) => {
                      const start = `${date}T${time}`
                      const selected = batch.rows.some((item) => item.start === batchStart(start))
                      return (
                        <button
                          key={time}
                          type="button"
                          aria-pressed={selected}
                          aria-label={t('batch.slot', { start })}
                          disabled={!selected && batch.unavailable(start)}
                          onClick={() => onCreateAt(start)}
                          className={cn(
                            'min-h-11 flex-1 rounded-lg border border-dashed px-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40',
                            selected ? 'border-primary bg-primary/10 text-primary' : 'bg-card',
                          )}
                        >
                          {time}{selected && ` · ${t('batch.draft')}`}
                        </button>
                      )
                    })}
                  </div>
                )}
                {!batch && empty &&
                  (row.covered ? (
                    <div aria-hidden="true" className={cn('h-11 rounded-xl', HATCH)} />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onCreateAt(`${date}T${label}`)
                      }}
                      aria-label={t('day.addAt', { time: label })}
                      title={t('day.addAt', { time: label })}
                      className="pressable flex h-11 w-full items-center justify-center rounded-xl border border-dashed border-border text-muted-foreground outline-none transition-colors duration-150 hover:border-input hover:bg-accent/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                    </button>
                  ))}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

const halfHours = slotStarts({ first: 0, last: 23 })

/** Mobile "Settimana": keep the list compact; only show destinations during a drag. */
export function WeekList({
  days,
  sessions,
  blocks,
  lookups,
  conflicts,
  onOpenSession,
  onOpenBlock,
  selected,
  busy,
  onMove,
}: SharedProps & {
  days: Date[]
  selected: Date
  busy: readonly CalendarSlot[]
  onMove: (id: Uuid) => void
}) {
  const { t } = useTranslation('agenda')
  const dragging = useMobileDragReschedule(busy, 'week')
  const today = new Date()
  return (
    <section aria-label={t('week.label')} data-testid="week-list" className="space-y-5">
      {dragging.movingDay &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-background p-2 select-none">
            <div className="flex max-h-full w-full max-w-md flex-col gap-2 rounded-2xl border bg-card p-3 shadow-card">
              <div className="flex h-16 shrink-0 items-center justify-between gap-2">
                <span role="status" className="text-sm font-semibold">
                  {formatLongDay(dragging.movingDay)} ·{' '}
                  {dragging.target
                    ? `${clockLabel(dragging.target.minutes)} · ${t(`drag.${dragging.target.state}`)}`
                    : t('drag.weekActive')}
                </span>
                <button type="button" className="min-h-11 underline" onClick={dragging.cancel}>
                  {t('drag.cancel')}
                </button>
              </div>
              <div className="grid grid-cols-7 gap-0.5">
                {days.map((day) => {
                  const date = toLocalDate(day)
                  return (
                    <div
                      key={date}
                      data-drag-day={date}
                      className={cn(
                        'grid min-h-11 place-content-center rounded-lg border text-center text-xs',
                        date === dragging.movingDay && 'border-primary bg-primary/15 font-bold',
                      )}
                    >
                      {formatLongDay(day).slice(0, 3)}
                      <br />
                      {day.getDate()}
                    </div>
                  )
                })}
              </div>
              <div
                data-drag-scroll=""
                className="grid min-h-0 grid-cols-6 gap-px overflow-y-auto overscroll-contain"
              >
                {halfHours.map((minutes) => (
                  <div
                    key={minutes}
                    data-drag-date={dragging.movingDay}
                    data-minutes={minutes}
                    className={cn(
                      'tabular grid min-h-11 place-content-center rounded border text-sm',
                      minutes === dragging.target?.minutes &&
                        'border-primary bg-primary/15 font-bold',
                    )}
                  >
                    {clockLabel(minutes)}
                  </div>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
      {days.map((day) => {
        const date = toLocalDate(day)
        const daySessions = sessions.filter((s) => s.start.startsWith(date))
        const dayBlocks = blocks.filter((b) => touchesDay(b, day))
        const items = [
          ...dayBlocks.map((slot) => ({ slot, kind: 'block' as const })),
          ...daySessions.map((slot) => ({ slot, kind: 'session' as const })),
        ].sort((a, b) => {
          if (a.slot.allDay !== b.slot.allDay) return a.slot.allDay ? -1 : 1
          return a.slot.start.localeCompare(b.slot.start)
        })
        const isToday = sameDay(day, today)
        return (
          <section key={date} aria-labelledby={`week-day-${date}`} data-testid="week-day">
            <h2
              id={`week-day-${date}`}
              className={cn(
                'mb-2 flex items-baseline gap-2 px-1 text-[0.9375rem] font-semibold',
                sameDay(day, selected) && 'text-link',
              )}
            >
              {formatLongDay(day)}
              {isToday && (
                <span className="text-xs font-semibold tracking-wide text-success uppercase">
                  {t('today')}
                </span>
              )}
            </h2>
            {items.length === 0 ? (
              <p className="px-1 text-sm text-muted-foreground">{t('week.empty')}</p>
            ) : (
              <div className="space-y-1.5">
                {items.map(({ slot, kind }) =>
                  kind === 'block' ? (
                    <UnavailabilityCard
                      key={slot.id}
                      slot={slot}
                      onOpen={() => {
                        onOpenBlock(slot.id)
                      }}
                    />
                  ) : (
                    <SessionCard
                      key={slot.id}
                      slot={slot}
                      lookups={lookups}
                      conflict={conflicts.has(slot.id)}
                      onDragStart={dragging.begin}
                      onMove={() => onMove(slot.id)}
                      dragPending={dragging.pending}
                      didDrag={dragging.didDrag}
                      onOpen={() => {
                        onOpenSession(slot.id)
                      }}
                    />
                  ),
                )}
              </div>
            )}
          </section>
        )
      })}
    </section>
  )
}
