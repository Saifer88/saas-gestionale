import { TrendingDown, TrendingUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Overview, TaxBreakdown } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import { cn } from '@/lib/cn'
import { useAmountsHidden } from '@/privacy/usePrivacy'
import { CARD, FigureTiles, SectionTitle } from './parts'

export function MonthlyComparison({
  income,
  expenses,
  breakdown,
}: {
  income: number
  expenses: number
  breakdown: TaxBreakdown
}) {
  const { t } = useTranslation('overview')
  const hidden = useAmountsHidden()
  const rows = [
    [
      'net-result',
      t('net.net'),
      breakdown.netCents,
      breakdown.netCents < 0 ? 'bg-destructive' : 'bg-success',
    ],
    ['income', t('income.title'), income, 'bg-primary'],
    ['expenses', t('expenses.title'), expenses, 'bg-muted-foreground'],
    [
      'taxes',
      t('taxes'),
      breakdown.rivalsaCents + breakdown.inpsCents + breakdown.taxCents,
      'bg-muted-foreground',
    ],
  ] as const
  const values = rows.map(([, , cents]) => cents)
  const min = Math.min(0, ...values)
  const range = Math.max(1, Math.max(0, ...values) - min)
  return (
    <figure aria-labelledby="monthly-comparison-title" className="mt-4 border-t pt-4">
      <figcaption
        id="monthly-comparison-title"
        className="mb-3 text-sm font-medium text-muted-foreground"
      >
        {t('comparison')}
      </figcaption>
      <div className="space-y-3">
        {rows.map(([key, label, cents, color]) => (
          <div
            key={key}
            data-testid={`overview-${key}-month`}
            className={key === 'net-result' ? 'border-b pb-3' : undefined}
          >
            <dl className="flex items-baseline justify-between gap-3">
              <dt className="font-medium">
                {label}
                {key === 'net-result' && !hidden && cents < 0 && (
                  <span className="ml-2 text-sm text-destructive">{t('net.loss')}</span>
                )}
                {key === 'taxes' && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {t('taxesDetail')}
                  </span>
                )}
              </dt>
              <dd
                className={cn(
                  'font-semibold tracking-tight tabular-nums',
                  key === 'net-result' ? 'text-3xl' : 'text-xl',
                )}
              >
                <MoneyText cents={cents} />
              </dd>
            </dl>
            {!hidden && (
              <div
                aria-hidden="true"
                className="relative mt-1 h-2 overflow-hidden rounded-full bg-muted"
              >
                {min < 0 && (
                  <span
                    className="absolute inset-y-0 z-10 border-l border-foreground"
                    style={{ left: `${(100 * -min) / range}%` }}
                  />
                )}
                <div
                  className={cn('absolute h-full rounded-full', color)}
                  style={{
                    left: `${(100 * (Math.min(0, cents) - min)) / range}%`,
                    width: `${(100 * Math.abs(cents)) / range}%`,
                  }}
                />
              </div>
            )}
          </div>
        ))}
      </div>
    </figure>
  )
}

export function IncomeCard({ income }: { income: Overview['income'] }) {
  const { t } = useTranslation('overview')
  return (
    <section aria-labelledby="overview-income-title" data-testid="overview-income">
      <SectionTitle id="overview-income-title">{t('income.title')}</SectionTitle>
      <div className={cn(CARD, 'p-3')}>
        <FigureTiles
          testIdPrefix="overview-income"
          className="sm:grid-cols-3 lg:grid-cols-2 [&>div:last-child]:col-span-2 sm:[&>div:last-child]:col-span-1 lg:[&>div:last-child]:col-span-2"
          figures={[
            { key: 'week', label: t('income.week'), cents: income.weekCents },
            { key: 'year', label: t('income.year'), cents: income.yearCents },
            {
              key: 'forecast',
              label: t('income.forecast'),
              cents: income.forecastCents,
              muted: true,
            },
          ]}
        />
      </div>
      <p className="px-1 pt-2 text-sm leading-snug text-muted-foreground">{t('income.footer')}</p>
    </section>
  )
}

export function ExpensesCard({ expenses }: { expenses: Overview['expenses'] }) {
  const { t } = useTranslation('overview')
  return (
    <section aria-labelledby="overview-expenses-title" data-testid="overview-expenses">
      <SectionTitle id="overview-expenses-title">{t('expenses.title')}</SectionTitle>
      <div className={cn(CARD, 'p-3')}>
        <FigureTiles
          testIdPrefix="overview-expenses"
          className="sm:grid-cols-3 lg:grid-cols-2 [&>div:last-child]:col-span-2 sm:[&>div:last-child]:col-span-1 lg:[&>div:last-child]:col-span-2"
          figures={[
            { key: 'week', label: t('expenses.week'), cents: expenses.weekCents },
            { key: 'year', label: t('expenses.year'), cents: expenses.yearCents },
            {
              key: 'future',
              label: t('expenses.future'),
              cents: expenses.futureCents,
              muted: true,
            },
          ]}
        />
      </div>
      <p className="px-1 pt-2 text-sm leading-snug text-muted-foreground">{t('expenses.footer')}</p>
    </section>
  )
}

/**
 * Personal balance (net profit − personal expenses) of the month and of the year. The sign is
 * carried by an icon and a word (never by colour alone); both are dropped while amounts are
 * hidden, so the direction does not leak.
 */
export function PersonalCard({ personal }: { personal: Overview['personal'] }) {
  const { t } = useTranslation('overview')
  const hidden = useAmountsHidden()
  const periods = [
    { key: 'month', label: t('personal.month'), data: personal.month },
    { key: 'year', label: t('personal.year'), data: personal.year },
  ] as const
  return (
    <section aria-labelledby="overview-personal-title" data-testid="overview-personal">
      <SectionTitle id="overview-personal-title">{t('personal.title')}</SectionTitle>
      <div className={cn(CARD, 'grid divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0')}>
        {periods.map(({ key, label, data }) => {
          const positive = data.balanceCents >= 0
          const Icon = positive ? TrendingUp : TrendingDown
          return (
            <div key={key} data-testid={`overview-personal-${key}`} className="px-4 py-3">
              <h3 className="text-sm font-medium text-muted-foreground">{label}</h3>
              <dl className="mt-1 space-y-1">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="flex items-center gap-1.5 text-[0.9375rem]">
                    {!hidden && (
                      <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                    )}
                    {t('personal.balance')}
                    {!hidden && (
                      <span className="sr-only">
                        {positive ? t('personal.positive') : t('personal.negative')}
                      </span>
                    )}
                  </dt>
                  <dd className="text-xl font-semibold">
                    <MoneyText cents={data.balanceCents} tone="auto" />
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 text-sm text-muted-foreground">
                  <dt>{t('personal.expenses')}</dt>
                  <dd>
                    <MoneyText cents={data.personalExpensesCents} tone="muted" />
                  </dd>
                </div>
              </dl>
            </div>
          )
        })}
      </div>
      <p className="px-1 pt-2 text-sm leading-snug text-muted-foreground">{t('personal.footer')}</p>
    </section>
  )
}
