import { TrendingDown, TrendingUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Overview, TaxBreakdown } from '@/api/types'
import { InfoTip, type TipRow } from '@/components/app/InfoTip'
import { MoneyText } from '@/components/app/MoneyText'
import { cn } from '@/lib/cn'
import { useAmountsHidden } from '@/privacy/usePrivacy'
import { CARD, SectionTitle } from './parts'

const money = (cents: number) => <MoneyText cents={cents} peek={false} />

/** T7 (Swift `TaxBreakdown.netSteps`): Neri + Bianchi − rivalsa − INPS − imposte − spese = Netto. */
function netSteps(b: TaxBreakdown, t: (key: string) => string): TipRow[] {
  return [
    { label: t('tip.net.black'), value: money(b.blackCents) },
    { op: '+', label: t('tip.net.white'), value: money(b.whiteCents) },
    { op: '−', label: t('tip.net.rivalsa'), value: money(b.rivalsaCents) },
    { op: '−', label: t('tip.net.inps'), value: money(b.inpsCents) },
    { op: '−', label: t('tip.net.tax'), value: money(b.taxCents) },
    { op: '−', label: t('tip.net.expenses'), value: money(b.expensesCents) },
    { op: '=', label: t('tip.net.result'), value: money(b.netCents) },
  ]
}

function BreakdownPeriod({
  periodKey,
  label,
  breakdown,
  primary,
}: {
  periodKey: 'month' | 'year'
  label: string
  breakdown: TaxBreakdown
  primary: boolean
}) {
  const { t } = useTranslation('overview')
  const hidden = useAmountsHidden()
  const profit = breakdown.netCents >= 0
  const Icon = profit ? TrendingUp : TrendingDown
  const details = [
    { key: 'black', label: t('net.black'), cents: breakdown.blackCents },
    { key: 'white', label: t('net.white'), cents: breakdown.whiteCents },
    { key: 'rivalsa', label: t('net.rivalsa'), cents: breakdown.rivalsaCents },
    { key: 'inps', label: t('net.inps'), cents: breakdown.inpsCents },
    { key: 'tax', label: t('net.tax'), cents: breakdown.taxCents },
    { key: 'expenses', label: t('net.expenses'), cents: breakdown.expensesCents },
  ]
  return (
    <div data-testid={`overview-net-${periodKey}`} className="min-w-0 px-4 py-4">
      <h3 className="text-sm font-medium text-muted-foreground">{label}</h3>
      <div className="mt-1 flex items-center gap-2">
        <p
          className={cn('flex items-center gap-2 font-semibold', primary ? 'text-3xl' : 'text-2xl')}
        >
          {/* The sign is an icon and a word, not only a colour; neither shows while hidden. */}
          {!hidden && <Icon className="size-5 text-muted-foreground" aria-hidden="true" />}
          <MoneyText cents={breakdown.netCents} animate tone="auto" />
          {!hidden && <span className="sr-only">{profit ? t('net.profit') : t('net.loss')}</span>}
        </p>
        <InfoTip
          testId={`overview-net-${periodKey}-info`}
          label={t('tip.triggerLabel', { name: `${t('net.title')} — ${label}` })}
          title={t('tip.title', { name: `${t('net.title')} — ${label}` })}
          rows={netSteps(breakdown, t as (key: string) => string)}
        />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
        {details.map((row) => (
          <div key={row.key} className="flex items-baseline justify-between gap-2">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd>
              <MoneyText cents={row.cents} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** Utile netto reale: the month as the hero figure, the year next to it (desktop) or below. */
export function NetProfitCard({ netProfit }: { netProfit: Overview['netProfit'] }) {
  const { t } = useTranslation('overview')
  return (
    <section aria-labelledby="overview-net-title" data-testid="overview-net">
      <SectionTitle id="overview-net-title">{t('net.title')}</SectionTitle>
      <div className={cn(CARD, 'grid divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0')}>
        <BreakdownPeriod
          periodKey="month"
          label={t('net.month')}
          breakdown={netProfit.month}
          primary
        />
        <BreakdownPeriod
          periodKey="year"
          label={t('net.year')}
          breakdown={netProfit.year}
          primary={false}
        />
      </div>
      <p className="px-1 pt-2 text-sm leading-snug text-muted-foreground">{t('net.footer')}</p>
    </section>
  )
}
