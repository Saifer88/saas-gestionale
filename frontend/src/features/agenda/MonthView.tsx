import { useTranslation } from 'react-i18next'
import { useContext } from 'react'
import { AgendaFeedback } from './feedback'
import type { CalendarSlot, Uuid } from '@/api/types'
import { cn } from '@/lib/cn'
import { formatLongDay, formatTime, toLocalDate } from '@/lib/dates'
import { monthGridDays, sameDay, touchesDay } from './domain/period'
import { HATCH, slotTitle, useBlockLabel } from './slot'
import { slotPeople, type AgendaLookups } from './useAgenda'

interface MonthViewProps {
  date: Date
  sessions: CalendarSlot[]
  blocks: CalendarSlot[]
  lookups: AgendaLookups
  /** Phones: dot counts only; desktop: up to 3 items per day + "+N". */
  variant: 'compact' | 'full'
  onShowDay: (day: Date) => void
  onOpenSession: (id: Uuid) => void
  onOpenBlock: (id: Uuid) => void
}

const MAX_ITEMS = 3

/** Month grid, Monday first; tapping a day switches to Giorno on it. */
export function MonthView({
  date,
  sessions,
  blocks,
  lookups,
  variant,
  onShowDay,
  onOpenSession,
  onOpenBlock,
}: MonthViewProps) {
  const { t } = useTranslation(['agenda', 'common'])
  const blockLabel = useBlockLabel()
  const moved = useContext(AgendaFeedback)?.moved
  const days = monthGridDays(date)
  const today = new Date()
  const weekdays = Array.from({ length: 7 }, (_, i) => String(i + 1) as '1')
  return (
    <section
      aria-label={t('month.label')}
      data-testid="month-view"
      className="rounded-2xl border bg-card shadow-card"
    >
      <div className="grid grid-cols-7 border-b" aria-hidden="true">
        {weekdays.map((key) => (
          <span
            key={key}
            className="py-2 text-center text-xs font-semibold tracking-wide text-muted-foreground uppercase"
          >
            {variant === 'full'
              ? t(`common:weekdaysShort.${key}`)
              : t(`common:weekdaysNarrow.${key}`)}
          </span>
        ))}
      </div>
      <ol className="grid grid-cols-7">
        {days.map((day, index) => {
          const key = toLocalDate(day)
          const inMonth = day.getMonth() === date.getMonth()
          const isToday = sameDay(day, today)
          const daySessions = sessions.filter((s) => s.start.startsWith(key))
          const dayBlocks = blocks.filter((b) => touchesDay(b, day))
          const count = daySessions.length
          const dayLabel = formatLongDay(day)
          const countLabel = count ? t('month.count', { count }) : t('month.none')
          const items = [
            ...dayBlocks.map((slot) => ({ slot, block: true })),
            ...daySessions.map((slot) => ({ slot, block: false })),
          ]
          const visible = items.slice(0, MAX_ITEMS)
          const hidden = items.length - visible.length
          return (
            <li
              key={key}
              data-testid="month-day"
              data-date={key}
              className={cn(
                'min-w-0 border-border',
                index % 7 !== 0 && 'border-l',
                index >= 7 && 'border-t',
                !inMonth && 'bg-muted/60',
                variant === 'compact' && moved && daySessions.some((s) => s.id === moved.id && s.start === moved.startDate) && 'agenda-moved',
              )}
            >
              {variant === 'compact' ? (
                <button
                  type="button"
                  onClick={() => {
                    onShowDay(day)
                  }}
                  aria-label={t('month.openDay', { day: dayLabel, summary: countLabel })}
                  aria-current={isToday ? 'date' : undefined}
                  className="pressable flex h-16 w-full flex-col items-center justify-start gap-1 pt-2 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <span
                    className={cn(
                      'tabular grid size-7 place-items-center rounded-full text-sm font-semibold',
                      !inMonth && 'text-muted-foreground',
                      isToday && 'bg-success text-success-foreground',
                    )}
                  >
                    {day.getDate()}
                  </span>
                  <span className="flex gap-0.5" aria-hidden="true">
                    {Array.from({ length: Math.min(count, 3) }, (_, dot) => (
                      <span key={dot} className="size-1.5 rounded-full bg-link" />
                    ))}
                    {dayBlocks.length > 0 && (
                      <span className="size-1.5 rounded-full bg-muted-foreground/60" />
                    )}
                  </span>
                </button>
              ) : (
                <div className="flex min-h-28 flex-col gap-0.5 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      onShowDay(day)
                    }}
                    aria-label={t('month.openDay', { day: dayLabel, summary: countLabel })}
                    aria-current={isToday ? 'date' : undefined}
                    className={cn(
                      'tabular grid size-7 place-items-center self-start rounded-full text-sm font-semibold outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
                      !inMonth && 'text-muted-foreground',
                      isToday && 'bg-success text-success-foreground hover:bg-success',
                    )}
                  >
                    {day.getDate()}
                  </button>
                  {visible.map(({ slot, block }) =>
                    block ? (
                      <button
                        key={slot.id}
                        type="button"
                        data-testid="month-block"
                        onClick={() => {
                          onOpenBlock(slot.id)
                        }}
                        className={cn(
                          'truncate rounded-md border border-dashed border-input px-1.5 py-0.5 text-left text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          HATCH,
                        )}
                      >
                        {blockLabel(slot)}
                      </button>
                    ) : (
                      <button
                        key={slot.id}
                        type="button"
                        data-testid="month-session"
                        onClick={() => {
                          onOpenSession(slot.id)
                        }}
                        className={cn(
                          'flex min-w-0 items-baseline gap-1 rounded-md px-1.5 py-0.5 text-left text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
                          slot.status === 'NO_SHOW' && 'text-muted-foreground line-through',
                          moved?.id === slot.id && moved.startDate === slot.start && 'agenda-moved',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'size-1.5 shrink-0 self-center rounded-full',
                            slot.status === 'COMPLETED'
                              ? 'bg-success'
                              : slot.status === 'PROVISIONAL'
                                ? 'bg-warning'
                                : slot.courseId
                                  ? 'bg-info-soft'
                                  : 'bg-link',
                          )}
                        />
                        <span className="tabular font-semibold">{formatTime(slot.start)}</span>
                        <span className="truncate">
                          {slotPeople(slot, lookups)
                            .map((p) => p.name)
                            .join(', ') || slotTitle(slot, lookups)}
                        </span>
                      </button>
                    ),
                  )}
                  {hidden > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onShowDay(day)
                      }}
                      className="self-start rounded-md px-1.5 py-0.5 text-xs font-semibold text-link outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {t('month.more', { count: hidden })}
                      <span className="sr-only">{t('month.moreHint')}</span>
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
