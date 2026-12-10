import { useTranslation } from 'react-i18next'
import type { CalendarSlot } from '@/api/types'
import { useCalendar } from '@/features/agenda/useAgenda'
import { cn } from '@/lib/cn'
import { formatLocalDateTime, toLocalDate } from '@/lib/dates'

type Outcome = 'paid' | 'unpaid' | 'pending' | 'noShow' | 'cancelled' | 'upcoming'

const outcomeOrder: Outcome[] = ['paid', 'unpaid', 'pending', 'noShow', 'cancelled', 'upcoming']

const outcomeDot: Record<Outcome, string> = {
  paid: 'border-success bg-success',
  unpaid: 'border-warning bg-warning',
  pending: 'border-2 border-warning bg-transparent',
  noShow: 'border-destructive bg-destructive',
  cancelled: 'border-muted-foreground/50 bg-muted-foreground/50',
  upcoming: 'border-primary/60 bg-transparent',
}

function outcomeOf(slot: CalendarSlot, time: string): Outcome {
  switch (slot.status) {
    case 'COMPLETED':
      return slot.participants?.some((p) => p.packageId === null && !p.paid) ? 'unpaid' : 'paid'
    case 'NO_SHOW':
      return 'noShow'
    case 'CANCELLED':
      return 'cancelled'
    default:
      return slot.end > time ? 'upcoming' : 'pending'
  }
}

export function WorkdayProgress({ now }: { now: Date }) {
  const { t } = useTranslation('overview')
  const calendar = useCalendar('giorno', now)
  const unavailable = (
    <button className="text-xs text-link" onClick={() => void calendar.refetch()}>
      {t('today.progress.retry')}
    </button>
  )
  if (calendar.isError) return unavailable
  if (!calendar.data || calendar.isPlaceholderData) return null

  const day = toLocalDate(now)
  const sessions = calendar.data.filter(
    (slot) => slot.type === 'SESSION' && slot.start.startsWith(day),
  )
  if (!sessions.length) return <span className="text-xs">{t('today.progress.empty')}</span>
  const time = formatLocalDateTime(now)
  const segments = sessions.map((slot) => ({ id: slot.id, outcome: outcomeOf(slot, time) }))
  const count = segments.filter((segment) => segment.outcome === 'upcoming').length
  const remaining = t('today.progress.remaining', { count })
  const breakdown = outcomeOrder
    .map((outcome) => ({
      outcome,
      count: segments.filter((segment) => segment.outcome === outcome).length,
    }))
    .filter((entry) => entry.count > 0)
    .map((entry) => `${t(`today.progress.outcomes.${entry.outcome}`)}: ${entry.count}`)
    .join(', ')

  return (
    <div className="ml-auto w-full max-w-48">
      <p className="mb-1 text-right text-sm font-medium text-foreground">{remaining}</p>
      <div
        role="progressbar"
        aria-label={t('today.progress.label')}
        aria-valuemin={0}
        aria-valuemax={sessions.length}
        aria-valuenow={sessions.length - count}
        aria-valuetext={`${t('today.progress.summary', {
          remaining,
          sessionCount: sessions.length,
        })} · ${breakdown}`}
        className="flex flex-nowrap justify-end gap-1"
      >
        {segments.map((segment) => (
          <span
            key={segment.id}
            aria-hidden="true"
            data-outcome={segment.outcome}
            title={t(`today.progress.outcomes.${segment.outcome}`)}
            className={cn(
              'h-2.5 max-w-2.5 min-w-0 flex-1 rounded-full border',
              outcomeDot[segment.outcome],
            )}
          />
        ))}
      </div>
    </div>
  )
}
