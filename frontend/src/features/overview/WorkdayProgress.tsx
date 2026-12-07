import { useTranslation } from 'react-i18next'
import { useCalendar } from '@/features/agenda/useAgenda'
import { formatLocalDateTime, toLocalDate } from '@/lib/dates'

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
  const dots = sessions.map((slot) => ({
    id: slot.id,
    remaining: (slot.status === 'PLANNED' || slot.status === 'PROVISIONAL') && slot.end > time,
  }))
  const count = dots.filter((dot) => dot.remaining).length
  const remaining = t('today.progress.remaining', { count })

  return (
    <div className="ml-auto max-w-40 text-right text-xs">
      <div
        role="progressbar"
        aria-label={t('today.progress.label')}
        aria-valuemin={0}
        aria-valuemax={dots.length}
        aria-valuenow={dots.length - count}
        aria-valuetext={t('today.progress.summary', { remaining, sessionCount: dots.length })}
        className="mb-1.5 flex flex-wrap justify-end gap-y-1"
      >
        {dots.map((dot) => (
          <span
            key={dot.id}
            aria-hidden="true"
            className="flex items-center before:h-px before:w-2 before:bg-primary/60 first:before:hidden"
          >
            <span className={`size-2.5 rounded-full border border-primary ${dot.remaining ? '' : 'bg-primary'}`} />
          </span>
        ))}
      </div>
      <p>{remaining}</p>
    </div>
  )
}
