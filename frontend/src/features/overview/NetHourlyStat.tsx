import { Clock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { MoneyText } from '@/components/app/MoneyText'

/**
 * Netto paga oraria (the one Swift top-right box that is kept): earned per worked hour over all
 * completed lessons. "—" (with a screen-reader word) when it cannot be computed or is not positive.
 */
export function NetHourlyStat({ cents }: { cents: number | null }) {
  const { t } = useTranslation('overview')
  const available = cents !== null && cents > 0
  return (
    <section
      aria-labelledby="overview-hourly-title"
      data-testid="overview-hourly"
      className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 px-1 text-sm text-muted-foreground"
    >
      <Clock className="size-3.5 self-center" aria-hidden="true" />
      <h2 id="overview-hourly-title" className="text-sm text-muted-foreground">
        {t('hourly.title')} · {t('hourly.allTime')}
      </h2>
      <p className="flex items-baseline gap-1 font-semibold text-foreground">
        {available ? (
          <>
            <MoneyText cents={cents} animate />
            <span className="text-sm font-normal text-muted-foreground">{t('hourly.unit')}</span>
          </>
        ) : (
          <>
            <span aria-hidden="true">—</span>
            <span className="sr-only">{t('hourly.unavailable')}</span>
          </>
        )}
      </p>
    </section>
  )
}
