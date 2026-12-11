import { ChevronRight, ListFilter } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { InfoTip } from '@/components/app/InfoTip'
import { MoneyText } from '@/components/app/MoneyText'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Skeleton } from '@/components/ui/skeleton'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { formatDay, formatMonth, toLocalDate } from '@/lib/dates'
import { expenseDetailsUrl, type ExpensePeriod } from './domain/filter'
import type { ExpenseSummary } from './domain/totals'

interface ExpenseTotalsProps {
  /** `undefined` while the list loads. */
  summary: ExpenseSummary | undefined
  now?: Date
  yearThrough?: Date
  /** Period shown on phones (desktop always shows both). */
  period: ExpensePeriod
  onPeriodChange: (period: ExpensePeriod) => void
  /** Movements currently filtered by one of the totals (highlighted, `aria-current`). */
  active?: { category: keyof ExpenseSummary; period: ExpensePeriod }
  className?: string
}

/**
 * Totals card (Swift `ExpensesView` top section): business expenses, personal expenses and
 * tax payments, each with the current month and the year up to the end of the current month.
 */
export function ExpenseTotals({
  summary,
  now = new Date(),
  yearThrough,
  period,
  onPeriodChange,
  active,
  className,
}: ExpenseTotalsProps) {
  const { t } = useTranslation(['expenses', 'common'])
  const locale = useLocale()
  return (
    <section aria-labelledby="expense-totals-title" className={cn('space-y-2', className)}>
      <div className="rounded-2xl border bg-card p-3 shadow-card">
        <div className="flex items-baseline justify-between gap-3 px-1 pt-0.5 pb-2.5">
          <div className="flex items-center gap-1.5">
            <h2 id="expense-totals-title" className="text-[0.9375rem] font-semibold">
              {t('totals.label')}
            </h2>
            <InfoTip
              label={t('common:about', { section: t('totals.label') })}
              title={t('totals.label')}
              description={t('totals.footer')}
            />
          </div>
          <p className="hidden text-sm text-muted-foreground first-letter:uppercase lg:block">
            {formatMonth(now, locale)}
          </p>
        </div>
        <SegmentedControl
          size="sm"
          aria-label={t('totals.periodLabel')}
          value={period}
          onValueChange={onPeriodChange}
          options={[
            {
              value: 'month',
              label: formatMonth(now, locale).replace(/^./, (c) => c.toUpperCase()),
            },
            {
              value: 'year',
              label: yearThrough ? t('totals.yearShort') : t('totals.yearToMonth'),
            },
          ]}
          className="mb-2.5 lg:hidden"
        />
        <div className="grid grid-cols-3 gap-2 lg:grid-cols-1 lg:gap-2.5">
          <TotalsColumn
            testId="expense-totals-business"
            title={t('totals.business')}
            month={summary?.business.month}
            year={summary?.business.year}
            shortTitle={t('totals.businessShort')}
            tint="business"
            period={period}
            activePeriod={active?.category === 'business' ? active.period : undefined}
            anchor={now}
            yearThrough={yearThrough}
          />
          <TotalsColumn
            testId="expense-totals-personal"
            title={t('totals.personal')}
            month={summary?.personal.month}
            year={summary?.personal.year}
            shortTitle={t('totals.personalShort')}
            tint="personal"
            period={period}
            activePeriod={active?.category === 'personal' ? active.period : undefined}
            anchor={now}
            yearThrough={yearThrough}
          />
          <TotalsColumn
            testId="expense-totals-tax"
            title={t('totals.taxPayments')}
            month={summary?.taxPayments.month}
            year={summary?.taxPayments.year}
            shortTitle={t('totals.taxShort')}
            tint="tax"
            period={period}
            activePeriod={active?.category === 'taxPayments' ? active.period : undefined}
            anchor={now}
            yearThrough={yearThrough}
          />
        </div>
      </div>
    </section>
  )
}

interface TotalsColumnProps {
  testId: string
  title: string
  shortTitle: string
  period: ExpensePeriod
  month: number | undefined
  year: number | undefined
  tint: 'business' | 'personal' | 'tax'
  /** Period of this category's totals filtering the movements, if any. */
  activePeriod?: ExpensePeriod
  anchor: Date
  yearThrough?: Date
}

function TotalsColumn({
  testId,
  title,
  shortTitle,
  period,
  month,
  year,
  tint,
  activePeriod,
  anchor,
  yearThrough,
}: TotalsColumnProps) {
  const { t } = useTranslation('expenses')
  const locale = useLocale()
  const monthLabel = formatMonth(anchor, locale)
  const rows = [
    { key: 'month', label: monthLabel, cents: month },
    {
      key: 'year',
      label: yearThrough
        ? t('totals.yearThrough', { day: formatDay(yearThrough, locale) })
        : t('totals.year', { month: monthLabel }),
      cents: year,
    },
  ] as const
  return (
    <div
      data-testid={testId}
      data-active={activePeriod ? '' : undefined}
      className={cn(
        'min-w-0 rounded-xl border-2 border-transparent px-2 pt-1.5 pb-0.5 transition-[background-color,border-color] duration-200 lg:px-2.5 lg:pt-2 lg:pb-2.5',
        tint === 'business'
          ? 'bg-[color-mix(in_srgb,var(--primary)_9%,var(--card))] data-[active]:border-primary data-[active]:bg-[color-mix(in_srgb,var(--primary)_18%,var(--card))]'
          : tint === 'personal'
            ? 'bg-[color-mix(in_srgb,var(--personal)_8%,var(--card))] data-[active]:border-personal data-[active]:bg-[color-mix(in_srgb,var(--personal)_16%,var(--card))]'
            : 'bg-[color-mix(in_srgb,var(--warning)_9%,var(--card))] data-[active]:border-warning data-[active]:bg-[color-mix(in_srgb,var(--warning)_18%,var(--card))]',
      )}
    >
      <h3
        className={cn(
          'text-sm leading-snug font-semibold',
          tint === 'business'
            ? 'text-link'
            : tint === 'personal'
              ? 'text-personal'
              : 'text-warning',
        )}
      >
        <span aria-hidden="true" className="lg:hidden">
          {shortTitle}
        </span>
        <span className="sr-only lg:not-sr-only">{title}</span>
      </h3>
      <dl className="lg:mt-2 lg:space-y-2">
        {rows.map((row) => (
          <div
            key={row.key}
            data-testid={`${testId}-${row.key}`}
            className={cn(row.key !== period && 'hidden lg:block')}
          >
            <dt className="sr-only text-xs font-medium text-muted-foreground lg:not-sr-only">
              {row.label}
            </dt>
            <dd className="mt-0.5">
              {row.cents === undefined ? (
                <Skeleton className="my-1 h-4 w-20 rounded-full" />
              ) : (
                <Link
                  to={expenseDetailsUrl(
                    toLocalDate(anchor).slice(0, 7),
                    row.key,
                    tint === 'tax' ? 'taxPayments' : tint,
                    row.key === 'year' && yearThrough ? toLocalDate(yearThrough) : undefined,
                  )}
                  aria-current={activePeriod === row.key ? 'page' : undefined}
                  className="pressable -mx-1 flex min-h-11 items-center justify-between gap-1 rounded-lg px-1 transition-colors duration-150 outline-none hover:bg-card/60 focus-visible:ring-2 focus-visible:ring-ring active:bg-card/80 aria-[current=page]:bg-card/70"
                >
                  <span className="sr-only">
                    {t('list.view', { category: title, period: row.label })}{' '}
                  </span>
                  <MoneyText
                    cents={row.cents}
                    peek={false}
                    wholeEuros
                    className="min-w-0 truncate text-[0.9375rem] font-semibold tabular-nums lg:text-[1.0625rem]"
                  />
                  {activePeriod === row.key ? (
                    <ListFilter className="size-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronRight
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}
                </Link>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
