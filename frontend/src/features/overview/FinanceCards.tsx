import { TrendingDown, TrendingUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Overview } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import { cn } from '@/lib/cn'
import { useAmountsHidden } from '@/privacy/usePrivacy'
import { CARD, FigureTiles, SectionTitle } from './parts'

export function IncomeCard({ income }: { income: Overview['income'] }) {
  const { t } = useTranslation('overview')
  return (
    <section aria-labelledby="overview-income-title" data-testid="overview-income">
      <SectionTitle id="overview-income-title">{t('income.title')}</SectionTitle>
      <div className={cn(CARD, 'p-3')}>
        <FigureTiles
          testIdPrefix="overview-income"
          className="sm:grid-cols-4 lg:grid-cols-2"
          figures={[
            { key: 'week', label: t('income.week'), cents: income.weekCents },
            { key: 'month', label: t('income.month'), cents: income.monthCents },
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
          className="sm:grid-cols-4 lg:grid-cols-2"
          figures={[
            { key: 'week', label: t('expenses.week'), cents: expenses.weekCents },
            { key: 'month', label: t('expenses.month'), cents: expenses.monthCents },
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
