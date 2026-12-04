import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { ClientRanking, Overview, Uuid } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import { cn } from '@/lib/cn'
import { CARD, SectionTitle } from './parts'

function Podium({
  periodKey,
  label,
  ranking,
  clientName,
}: {
  periodKey: 'month' | 'year'
  label: string
  ranking: ClientRanking[]
  clientName: (id: Uuid) => string | undefined
}) {
  const { t } = useTranslation('overview')
  return (
    <div data-testid={`overview-best-${periodKey}`} className="min-w-0 py-2">
      <h3 className="px-4 pt-1 pb-1 text-sm font-medium text-muted-foreground">{label}</h3>
      {ranking.length === 0 ? (
        <p className="px-4 py-3 text-[0.9375rem] text-muted-foreground">{t('best.empty')}</p>
      ) : (
        <ol>
          {ranking.map((entry, index) => (
            <li key={entry.clientId} data-testid="overview-best-row">
              <Link
                to={`/clienti/${entry.clientId}`}
                viewTransition
                className="pressable flex min-h-12 items-center gap-3 px-4 py-2 transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                {/* The place is a number, never only a medal colour. */}
                <span
                  aria-hidden="true"
                  className={cn(
                    'tabular flex size-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold',
                    index === 0 && 'bg-primary text-primary-foreground',
                  )}
                >
                  {index + 1}°
                </span>
                <span className="sr-only">{t('best.place', { rank: index + 1 })}</span>
                <span className="min-w-0 flex-1 truncate text-[0.9375rem] font-medium">
                  {clientName(entry.clientId) ?? t('unknownClient')}
                </span>
                <MoneyText cents={entry.totalCents} peek={false} className="text-[0.9375rem]" />
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

/** Migliori clienti: podium (max 3) of the selected month and of the year. */
export function BestClientsCard({
  best,
  clientName,
}: {
  best: Overview['bestClients']
  clientName: (id: Uuid) => string | undefined
}) {
  const { t } = useTranslation('overview')
  return (
    <section aria-labelledby="overview-best-title" data-testid="overview-best">
      <SectionTitle id="overview-best-title">{t('best.title')}</SectionTitle>
      <div className={cn(CARD, 'grid divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0')}>
        <Podium
          periodKey="month"
          label={t('best.month')}
          ranking={best.month}
          clientName={clientName}
        />
        <Podium
          periodKey="year"
          label={t('best.year')}
          ranking={best.year}
          clientName={clientName}
        />
      </div>
      <p className="px-1 pt-2 text-sm leading-snug text-muted-foreground">{t('best.footer')}</p>
    </section>
  )
}
