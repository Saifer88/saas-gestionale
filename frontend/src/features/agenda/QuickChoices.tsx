import { CalendarX2 } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { CalendarSlot, LocalDateTime, Uuid } from '@/api/types'
import { ChoiceChips } from '@/components/app/ChoiceChips'
import { useLocale } from '@/i18n'
import { formatTime, formatWeekdayDay, parseLocalDateTime, toLocalDate } from '@/lib/dates'
import { availableHours, startOnDay, suggestedDays } from './domain/suggestions'
import { useNow } from './useNow'

interface QuickChoicesProps {
  /** The chosen start (`null` while the date/time inputs are invalid). */
  start: LocalDateTime | null
  durationMinutes: number
  /** Calendar slots of the weeks shown (sessions + unavailability). */
  busy: readonly CalendarSlot[]
  /** The session being moved/edited (never blocks itself). */
  excludingId?: Uuid | null
  onChange: (start: LocalDateTime) => void
  disabled?: boolean
}

/**
 * Swift `AppointmentQuickChoices`: weekday chips from today to next Friday ("Mercoledì 9") and
 * the free quick hours of the chosen day for the duration ("Orario · 60 minuti"). Refreshed
 * every minute, so past hours disappear.
 */
export function QuickChoices({
  start,
  durationMinutes,
  busy,
  excludingId = null,
  onChange,
  disabled = false,
}: QuickChoicesProps) {
  const { t } = useTranslation('agenda')
  const locale = useLocale()
  const id = useId()
  const now = useNow()
  const days = suggestedDays(now)
  const current = start ? parseLocalDateTime(start) : null
  const day = current ?? days[0] ?? now
  const hours = availableHours(day, durationMinutes, busy, excludingId, now)
  const dayKey = toLocalDate(day)

  return (
    <div className="space-y-4 px-4 py-3" data-testid="quick-choices">
      <div className="space-y-2">
        <p id={`${id}-days`} className="text-sm leading-snug font-medium">
          {t('quick.days')}
        </p>
        <ChoiceChips
          aria-labelledby={`${id}-days`}
          minWidth="8.5rem"
          options={days.map((item) => ({
            value: toLocalDate(item),
            label: formatWeekdayDay(item, locale),
            disabled,
          }))}
          value={current && days.some((item) => toLocalDate(item) === dayKey) ? dayKey : null}
          onChange={(value) => {
            const target = days.find((item) => toLocalDate(item) === value)
            if (!target) return
            onChange(
              startOnDay(
                target,
                start ?? `${value}T09:00:00`,
                durationMinutes,
                busy,
                excludingId,
                now,
              ),
            )
          }}
        />
      </div>
      <div className="space-y-2">
        <p id={`${id}-hours`} className="text-sm leading-snug font-medium">
          {t('quick.hours', { count: durationMinutes })}
        </p>
        {hours.length === 0 ? (
          <p
            className="flex items-start gap-2 text-[0.9375rem] text-muted-foreground"
            data-testid="no-quick-hours"
          >
            <CalendarX2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t('quick.noHours')}
          </p>
        ) : (
          <ChoiceChips
            aria-labelledby={`${id}-hours`}
            options={hours.map((hour) => ({
              value: hour,
              label: formatTime(hour),
              disabled,
            }))}
            value={start && hours.includes(start) ? start : null}
            onChange={onChange}
          />
        )}
      </div>
    </div>
  )
}
