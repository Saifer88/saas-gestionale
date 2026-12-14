import { Flag, TrendingDown, TrendingUp } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { expenseDetailsUrl, type ExpensePeriod } from '@/features/expenses/domain/filter'
import type { ExpenseSummary } from '@/features/expenses/domain/totals'
import type { Overview, TaxBreakdown } from '@/api/types'
import { InfoTip } from '@/components/app/InfoTip'
import { MoneyText } from '@/components/app/MoneyText'
import { Hint } from '@/components/ui/tooltip'
import { cn } from '@/lib/cn'
import { formatDay } from '@/lib/dates'
import { useAmountsHidden } from '@/privacy/usePrivacy'
import { breakEvenHue, daysInMonthOf } from './domain/breakEven'
import { CARD, FigureTiles, OverviewHelp, SectionTitle } from './parts'

export function PeriodComparison({
  period,
  anchor,
  income,
  expenses,
  breakdown,
  expensesThrough,
  breakEven,
}: {
  period: 'month' | 'year'
  anchor: string
  income: number
  expenses: number
  breakdown: TaxBreakdown
  expensesThrough?: string
  /** Month only: the break-even day and whether the month is past, current or future. */
  /** `today`: day of the month, colours a break-even not reached yet in the current month. */
  breakEven?: { day: string | null; when: 'past' | 'current' | 'future'; today: number }
}) {
  const { t } = useTranslation('overview')
  const hidden = useAmountsHidden()
  const share = (cents: number) =>
    hidden || income <= 0
      ? null
      : t('composition.share', {
          percent: Math.max(-999, Math.min(999, Math.round((100 * cents) / income))),
        })
  const title = t(`composition.${period}.title`)
  const netTitle = t(`composition.${period}.netTitle`)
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
    <figure aria-labelledby={`${period}-comparison-title`} className="mt-4 border-t pt-4">
      <figcaption className="mb-2 flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <span id={`${period}-comparison-title`}>{title}</span>
        <OverviewHelp
          section={title}
          title={t(`composition.${period}.helpTitle`)}
          description={
            !hidden && loss
              ? `${t(`composition.${period}.${selected}`)} ${t('composition.shortfall')}`
              : t(`composition.${period}.${selected}`)
          }
        />
        {breakEven &&
          breakdown.expensesCents > 0 &&
          (breakEven.day !== null || breakEven.when !== 'future') && (
            <span
              className="ml-auto"
              style={
                {
                  // Green early in the month, yellow then red near its end (past + missed: red).
                  '--break-even-hue': breakEvenHue(
                    breakEven.day
                      ? Number(breakEven.day.slice(8, 10))
                      : breakEven.when === 'current'
                        ? breakEven.today
                        : daysInMonthOf(anchor),
                    daysInMonthOf(anchor),
                  ),
                } as CSSProperties
              }
            >
              <InfoTip
                testId="month-break-even"
                label={t('net.breakEvenTitle')}
                title={t('net.breakEvenTitle')}
                description={t('net.breakEvenHelp')}
                className="gap-1 px-1 text-xs no-underline text-[hsl(var(--break-even-hue)_70%_30%)] hover:text-[hsl(var(--break-even-hue)_70%_30%)] dark:text-[hsl(var(--break-even-hue)_70%_62%)] dark:hover:text-[hsl(var(--break-even-hue)_70%_62%)]"
              >
                <Flag className="size-4 shrink-0" aria-hidden="true" />
                {breakEven.day ? (
                  <>
                    {/* The month is already in the period switcher: just the day. */}
                    <span aria-hidden="true">{Number(breakEven.day.slice(8, 10))}</span>
                    <span className="sr-only">{formatDay(breakEven.day)}</span>
                  </>
                ) : (
                  t(breakEven.when === 'current' ? 'net.breakEvenPendingShort' : 'net.breakEvenMissedShort')
                )}
              </InfoTip>
            </span>
          )}
      </figcaption>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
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
              {share(breakdown.netCents) && (
                <span
                  data-testid={`${period}-net-share`}
                  className="block text-xs text-muted-foreground"
                >
                  {share(breakdown.netCents)}
                </span>
              )}
            </div>
            <InfoTip
              testId={`overview-net-${period}-info`}
              label={t('tip.triggerLabel', { name: netTitle })}
              title={t('tip.title', { name: netTitle })}
              className="size-7 shrink-0"
              rows={[
                { label: t('tip.net.black'), value: calculationAmount(breakdown.blackCents) },
                {
                  op: '+',
                  label: t('tip.net.white'),
                  value: calculationAmount(breakdown.whiteCents),
                },
                {
                  op: '−',
                  label: t('tip.net.rivalsa'),
                  value: calculationAmount(breakdown.rivalsaCents),
                },
                {
                  op: '−',
                  label: t('tip.net.inps'),
                  value: calculationAmount(breakdown.inpsCents),
                },
                { op: '−', label: t('tip.net.tax'), value: calculationAmount(breakdown.taxCents) },
                {
                  op: '−',
                  label: t('tip.net.expenses'),
                  value: calculationAmount(breakdown.expensesCents),
                },
                {
                  op: '=',
                  label: t('tip.net.result'),
                  value: calculationAmount(breakdown.netCents),
                },
              ]}
            />
          </div>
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
            data-testid={`${period}-composition`}
            className="data-bar relative mt-4 flex h-11 overflow-hidden rounded-xl bg-muted"
          >
            {segments
              .filter((item) => item.cents > 0)
              .map(({ key, cents, label, color }) => (
                <Hint key={key} label={[label, share(cents)].filter(Boolean).join(' · ')}>
                  <button
                    type="button"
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
                </Hint>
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
          <p className="mt-4 rounded-lg bg-muted p-3 text-sm">{t(`composition.${period}.empty`)}</p>
        ))}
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
              {share(cents) && (
                <span
                  data-testid={`${period}-${key}-share`}
                  className="block text-xs text-muted-foreground"
                >
                  {share(cents)}
                </span>
              )}
            </button>
          ))}
      </div>
      {selected === 'expenses' && (period === 'month' || expensesThrough) && (
        <Link
          to={expenseDetailsUrl(anchor, period, 'business', expensesThrough)}
          className="mt-2 inline-flex min-h-11 items-center text-sm text-link underline"
        >
          {t('expenses.details')}
        </Link>
      )}
    </figure>
  )
}

const calculationAmount = (cents: number) => <MoneyText cents={cents} peek={false} />

interface PeriodLabels {
  month: string
  year: string
  yearToMonth: string
}

export function IncomeCard({
  income,
  periods,
}: {
  income: Overview['income']
  periods: PeriodLabels
}) {
  const { t } = useTranslation('overview')
  return (
    <section aria-labelledby="overview-income-title" data-testid="overview-income">
      <SectionTitle
        id="overview-income-title"
        help={{ title: t('income.helpTitle'), description: t('income.footer') }}
      >
        {t('income.title')}
      </SectionTitle>
      <div className={cn(CARD, 'p-3')}>
        <FigureTiles
          testIdPrefix="overview-income"
          figures={[
            { key: 'month', label: periods.month, cents: income.monthCents },
            { key: 'year', label: periods.year, cents: income.yearCents },
          ]}
        />
      </div>
    </section>
  )
}

export function ExpensesCard({
  expenses,
  periods,
  anchor,
}: {
  expenses: Overview['expenses']
  periods: PeriodLabels
  anchor: string
}) {
  const { t } = useTranslation(['overview', 'expenses'])
  return (
    <section aria-labelledby="overview-expenses-title" data-testid="overview-expenses">
      <SectionTitle
        id="overview-expenses-title"
        help={{ title: t('expenses.helpTitle'), description: t('expenses.footer') }}
      >
        {t('expenses.title')}
      </SectionTitle>
      <div className={cn(CARD, 'p-3')}>
        <FigureTiles
          testIdPrefix="overview-expenses"
          figures={(['month', 'year'] as const).map((period) => {
            const label = period === 'month' ? periods.month : periods.yearToMonth
            return {
              key: period,
              label,
              cents: expenses[`${period}Cents`],
              link: {
                to: expenseDetailsUrl(anchor, period, 'business'),
                label: t('expenses:list.view', {
                  category: t('expenses:totals.business'),
                  period: label,
                }),
              },
            }
          })}
        />
      </div>
    </section>
  )
}

/**
 * Personal cash balance, subtracting personal expenses and tax payments actually recorded.
 * The sign is carried by an icon and a word (never by colour alone); both are dropped while
 * amounts are hidden, so the direction does not leak.
 */
export function PersonalCard({
  personal,
  expenses,
  periods,
  anchor,
}: {
  personal: Overview['personal']
  expenses: Overview['expenses']
  periods: PeriodLabels
  anchor: string
}) {
  const { t } = useTranslation(['overview', 'expenses'])
  const hidden = useAmountsHidden()
  const rows = [
    { key: 'month', label: periods.month, data: personal.month },
    { key: 'year', label: periods.yearToMonth, data: personal.year },
  ] as const
  const expenseAmount = (cents: number, period: ExpensePeriod, category: keyof ExpenseSummary) => (
    <Link
      to={expenseDetailsUrl(anchor, period, category)}
      className="text-link underline underline-offset-4"
    >
      <span className="sr-only">
        {t('expenses:list.view', {
          category: t(`expenses:totals.${category}`),
          period: period === 'month' ? periods.month : periods.yearToMonth,
        })}{' '}
      </span>
      {calculationAmount(cents)}
    </Link>
  )
  return (
    <section aria-labelledby="overview-personal-title" data-testid="overview-personal">
      <SectionTitle
        id="overview-personal-title"
        help={{ title: t('personal.helpTitle'), description: t('personal.footer') }}
      >
        {t('personal.title')}
      </SectionTitle>
      <div className={cn(CARD, 'grid divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0')}>
        {rows.map(({ key, label, data }) => {
          const positive = data.balanceCents >= 0
          const Icon = positive ? TrendingUp : TrendingDown
          const balanceTitle = t(`personal.calculation.${key}`)
          return (
            <div key={key} data-testid={`overview-personal-${key}`} className="px-4 py-3">
              <h3 className="text-sm font-medium text-muted-foreground">{label}</h3>
              <dl className="mt-1">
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
                  <dd className="flex shrink-0 items-center gap-2">
                    <MoneyText
                      cents={data.balanceCents}
                      animate
                      tone="auto"
                      className="text-xl font-semibold"
                    />
                    <InfoTip
                      label={t('tip.triggerLabel', { name: balanceTitle })}
                      title={t('tip.title', { name: balanceTitle })}
                      className="size-7 shrink-0"
                      rows={[
                        {
                          label: t('personal.paidIncome'),
                          value: calculationAmount(data.paidIncomeCents),
                        },
                        {
                          op: '−',
                          label: t('personal.operatingExpenses'),
                          value: expenseAmount(expenses[`${key}Cents`], key, 'business'),
                        },
                        {
                          op: '−',
                          label: t('personal.expenses'),
                          value: expenseAmount(data.personalExpensesCents, key, 'personal'),
                        },
                        {
                          op: '−',
                          label: t('personal.taxPayments'),
                          value: expenseAmount(data.taxPaymentsCents, key, 'taxPayments'),
                        },
                        {
                          op: '=',
                          label: t('personal.balance'),
                          value: calculationAmount(data.balanceCents),
                        },
                      ]}
                    />
                  </dd>
                </div>
              </dl>
            </div>
          )
        })}
      </div>
    </section>
  )
}
