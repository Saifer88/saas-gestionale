import { Ban, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CalendarSlot, Uuid } from '@/api/types'
import { cn } from '@/lib/cn'
import { formatLongDay, toLocalDate } from '@/lib/dates'
import { clockLabel, hourRows } from './domain/layout'
import { sameDay, touchesDay } from './domain/period'
import { timeRange } from './format'
import { SessionCard } from './SessionCard'
import { HATCH, useBlockLabel } from './slot'
import type { AgendaLookups } from './useAgenda'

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
}: SharedProps & { day: Date; onCreateAt: (start: string) => void }) {
  const { t } = useTranslation('agenda')
  const date = toLocalDate(day)
  const allDay = blocks.filter((b) => b.allDay && touchesDay(b, day))
  const timed = blocks.filter((b) => !b.allDay)
  const rows = hourRows(day, sessions, timed)
  return (
    <section aria-label={t('day.label')} data-testid="day-view" className="space-y-2">
      {allDay.map((block) => (
        <UnavailabilityCard
          key={block.id}
          slot={block}
          onOpen={() => {
            onOpenBlock(block.id)
          }}
        />
      ))}
      <ol className="space-y-1.5">
        {rows.map((row) => {
          const label = clockLabel(row.hour * 60)
          const empty = row.sessions.length === 0 && row.blocks.length === 0
          return (
            <li key={row.hour} data-testid="hour-row" data-hour={row.hour} className="flex gap-2.5">
              <span className="tabular w-11 shrink-0 pt-2.5 text-xs font-semibold text-muted-foreground">
                {label}
              </span>
              <div className="min-w-0 flex-1 space-y-1.5">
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
                  />
                ))}
                {empty &&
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

/** Mobile "Settimana": the week as a list grouped by day. */
export function WeekList({
  days,
  sessions,
  blocks,
  lookups,
  conflicts,
  onOpenSession,
  onOpenBlock,
  selected,
}: SharedProps & { days: Date[]; selected: Date }) {
  const { t } = useTranslation('agenda')
  const today = new Date()
  return (
    <section aria-label={t('week.label')} data-testid="week-list" className="space-y-5">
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
