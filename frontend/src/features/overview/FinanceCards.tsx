import { TrendingDown, TrendingUp } from 'lucide-react'
import { useState } from 'react'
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
  const taxes = breakdown.rivalsaCents + breakdown.inpsCents + breakdown.taxCents
  const segments = [
    { key: 'net', label: t('net.net'), cents: breakdown.netCents, color: 'bg-success' },
    { key: 'expenses', label: t('expenses.title'), cents: expenses, color: 'bg-muted-foreground' },
    { key: 'taxes', label: t('taxes'), cents: taxes, color: 'bg-primary' },
  ] as const
  const [selected, select] = useState<(typeof segments)[number]['key'] | 'income'>('net')
  const loss = breakdown.netCents < 0
  const scale = Math.max(income, expenses + taxes)
  return (
    <figure aria-labelledby="monthly-comparison-title" className="mt-4 border-t pt-4">
      <figcaption
        id="monthly-comparison-title"
        className="mb-3 text-sm font-medium text-muted-foreground"
      >
        {t('comparison')}
      </figcaption>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="relative min-h-11 rounded-lg hover:bg-muted">
          <button
            type="button"
            onClick={() => select('net')}
            aria-pressed={selected === 'net'}
            className="block text-sm font-medium after:absolute after:inset-0"
          >
            {t('net.net')}
            {!hidden && loss && ` · ${t('net.loss')}`}
          </button>
          <MoneyText
            cents={breakdown.netCents}
            animate
            tone="auto"
            className={cn('text-4xl font-semibold tracking-tight', hidden && 'relative')}
          />
        </div>
        <button
          type="button"
          aria-pressed={selected === 'income'}
          onClick={() => select('income')}
          className="min-h-11 rounded-lg px-2 text-right text-sm hover:bg-muted aria-pressed:bg-muted"
        >
          {t('income.title')}{' '}
          <MoneyText cents={income} animate peek={false} className="block font-semibold" />
        </button>
      </div>
      {!hidden &&
        (scale > 0 ? (
          <div
            data-testid="month-composition"
            className="data-bar relative mt-4 flex h-11 overflow-hidden rounded-xl bg-muted"
          >
            {segments
              .filter((item) => item.cents > 0)
              .map(({ key, cents, label, color }) => (
                <button
                  type="button"
                  key={key}
                  aria-label={label}
                  aria-pressed={selected === key}
                  onClick={() => select(key)}
                  className={cn(
                    color,
                    'data-bar-segment min-w-0 cursor-pointer border-r border-card focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-4',
                    selected !== key && selected !== 'income' && 'opacity-65',
                  )}
                  style={{ width: `${(100 * cents) / scale}%` }}
                />
              ))}
            {loss && (
              <span
                aria-hidden="true"
                className="data-bar-segment pointer-events-none absolute inset-y-0 right-0 border-l-2 border-foreground bg-[repeating-linear-gradient(135deg,transparent_0_4px,var(--card)_4px_6px)]"
                style={{ width: `${(100 * (scale - income)) / scale}%` }}
              />
            )}
          </div>
        ) : (
          <p className="mt-4 rounded-lg bg-muted p-3 text-sm">{t('composition.empty')}</p>
        ))}
      {!hidden && loss && <p className="mt-2 text-sm">{t('composition.shortfall')}</p>}
      <div className="mt-3 grid grid-cols-2 gap-1">
        {segments
          .filter(({ key }) => key !== 'net')
          .map(({ key, label, cents, color }) => (
            <button
              type="button"
              key={key}
              aria-pressed={selected === key}
              onClick={() => select(key)}
              className="min-h-11 min-w-0 rounded-lg border border-transparent px-1 py-2 text-left hover:bg-muted aria-pressed:border-border aria-pressed:bg-muted sm:px-3"
            >
              <span className="block text-xs font-medium">
                <span
                  aria-hidden="true"
                  className={cn('mr-1 inline-block size-2 rounded-full', color)}
                />
                {label}
              </span>
              <MoneyText cents={cents} animate peek={false} className="text-sm font-semibold" />
            </button>
          ))}
      </div>
      <p aria-live="polite" className="mt-3 border-t px-1 pt-3 text-sm text-muted-foreground">
        {t(`composition.${selected}`)}
      </p>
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
                    <MoneyText cents={data.balanceCents} animate tone="auto" />
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 text-sm text-muted-foreground">
                  <dt>{t('personal.expenses')}</dt>
                  <dd>
                    <MoneyText cents={data.personalExpensesCents} animate tone="muted" />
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
