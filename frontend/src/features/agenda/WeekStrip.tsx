import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useRef, type CSSProperties, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { formatLongDay, toLocalDate, weekDays } from '@/lib/dates'
import { sameDay } from './domain/period'

interface WeekStripProps {
  /** The selected day. */
  date: Date
  /** `YYYY-MM-DD` of the days with at least one session (dot). */
  busyDays: ReadonlySet<string>
  showWeekends: boolean
  onSelect: (day: Date) => void
  /** Previous (−1) / next (+1) week. */
  onShiftWeek: (direction: -1 | 1) => void
}

const SWIPE_DISTANCE = 48

/**
 * Mobile 7-day strip (Mon–Sun): narrow weekday + day number, dot on days with sessions, today
 * highlighted. Chevrons and a horizontal swipe change week; tapping a day selects it.
 */
export function WeekStrip({ date, busyDays, showWeekends, onSelect, onShiftWeek }: WeekStripProps) {
  const { t } = useTranslation(['agenda', 'common'])
  const days = showWeekends ? weekDays(date) : weekDays(date).slice(0, 5)
  const today = new Date()
  const start = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(false)
  const selectedIndex = days.findIndex((day) => sameDay(day, date))
  const onPointerDown = (event: PointerEvent) => {
    start.current = { x: event.clientX, y: event.clientY }
    swiped.current = false
  }
  const onPointerUp = (event: PointerEvent) => {
    const origin = start.current
    start.current = null
    if (!origin) return
    const dx = event.clientX - origin.x
    const dy = event.clientY - origin.y
    if (Math.abs(dx) >= SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swiped.current = true
      onShiftWeek(dx < 0 ? 1 : -1)
    }
  }

  return (
    <div className="flex items-center gap-0.5" data-testid="week-strip">
      <Button
        variant="ghost"
        size="icon"
        className="-ml-2 shrink-0 text-link"
        aria-label={t('nav.previousWeek')}
        onClick={() => {
          onShiftWeek(-1)
        }}
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
      </Button>
      <div
        role="group"
        aria-label={t('strip.label')}
        className={cn('grid min-w-0 flex-1 touch-pan-y gap-1 overflow-hidden', showWeekends ? 'grid-cols-7' : 'grid-cols-5')}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          start.current = null
        }}
      >
        {selectedIndex >= 0 && (
          <span
            aria-hidden="true"
            className="agenda-day-indicator rounded-2xl bg-primary shadow-card"
            style={{ '--agenda-day-index': selectedIndex } as CSSProperties}
          />
        )}
        {days.map((day, index) => {
          const key = toLocalDate(day)
          const selected = sameDay(day, date)
          const isToday = sameDay(day, today)
          const busy = busyDays.has(key)
          const label = formatLongDay(day)
          return (
            <button
              key={key}
              type="button"
              data-testid="strip-day"
              data-date={key}
              aria-pressed={selected}
              aria-current={isToday ? 'date' : undefined}
              onClick={() => {
                if (swiped.current) {
                  swiped.current = false
                  return
                }
                onSelect(day)
              }}
              style={{ gridRow: 1, gridColumn: index + 1 }}
              className={cn(
                'pressable relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-2xl outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring',
                selected
                  ? 'text-primary-foreground'
                  : 'text-foreground hover:bg-accent',
              )}
            >
              <span className="sr-only">
                {busy ? t('strip.hasSessions', { day: label }) : label}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'text-[0.6875rem] font-semibold tracking-wide uppercase',
                  selected
                    ? 'text-primary-foreground'
                    : isToday
                      ? 'text-success'
                      : 'text-muted-foreground',
                )}
              >
                {t(`common:weekdaysNarrow.${String(index + 1) as '1'}`)}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'tabular text-base leading-none font-semibold',
                  isToday && !selected && 'text-success',
                )}
              >
                {day.getDate()}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'size-1.5 rounded-full',
                  busy ? (selected ? 'bg-primary-foreground' : 'bg-link') : 'bg-transparent',
                )}
              />
            </button>
          )
        })}
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="-mr-2 shrink-0 text-link"
        aria-label={t('nav.nextWeek')}
        onClick={() => {
          onShiftWeek(1)
        }}
      >
        <ChevronRight className="size-5" aria-hidden="true" />
      </Button>
    </div>
  )
}
