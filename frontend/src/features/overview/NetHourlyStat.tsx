import { Clock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { MoneyText } from '@/components/app/MoneyText'
import { cn } from '@/lib/cn'
import { CARD } from './parts'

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
      className={cn(CARD, 'flex items-center gap-3 px-4 py-3')}
    >
      <Clock className="size-5 shrink-0 text-link" strokeWidth={1.9} aria-hidden="true" />
      <div className="min-w-0">
        <h2 id="overview-hourly-title" className="text-sm text-muted-foreground">
          {t('hourly.title')}
        </h2>
        <p className="flex items-baseline gap-1.5 text-xl font-semibold">
          {available ? (
            <>
              <MoneyText cents={cents} />
              <span className="text-sm font-normal text-muted-foreground">{t('hourly.unit')}</span>
            </>
          ) : (
            <>
              <span aria-hidden="true">—</span>
              <span className="sr-only">{t('hourly.unavailable')}</span>
            </>
          )}
        </p>
      </div>
    </section>
  )
}
