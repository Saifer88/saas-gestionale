import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { InfoTip } from '@/components/app/InfoTip'
import { MoneyText } from '@/components/app/MoneyText'
import { Skeleton } from '@/components/ui/skeleton'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { formatDay, formatMonth, toLocalDate } from '@/lib/dates'
import { expenseDetailsUrl } from './domain/filter'
import type { ExpenseSummary } from './domain/totals'

interface ExpenseTotalsProps {
  /** `undefined` while the list loads. */
  summary: ExpenseSummary | undefined
  now?: Date
  yearThrough?: Date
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
          <p className="text-sm text-muted-foreground first-letter:uppercase">
            {formatMonth(now, locale)}
          </p>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-1">
          <TotalsColumn
            testId="expense-totals-business"
            title={t('totals.business')}
            month={summary?.business.month}
            year={summary?.business.year}
            tint="business"
            anchor={now}
            yearThrough={yearThrough}
          />
          <TotalsColumn
            testId="expense-totals-personal"
            title={t('totals.personal')}
            month={summary?.personal.month}
            year={summary?.personal.year}
            tint="personal"
            anchor={now}
            yearThrough={yearThrough}
          />
          <TotalsColumn
            testId="expense-totals-tax"
            title={t('totals.taxPayments')}
            month={summary?.taxPayments.month}
            year={summary?.taxPayments.year}
            tint="tax"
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
  month: number | undefined
  year: number | undefined
  tint: 'business' | 'personal' | 'tax'
  anchor: Date
  yearThrough?: Date
}

function TotalsColumn({
  testId,
  title,
  month,
  year,
  tint,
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
      className={cn(
        'min-w-0 rounded-xl px-3 pt-2.5 pb-3',
        tint === 'business'
          ? 'bg-[color-mix(in_srgb,var(--primary)_9%,var(--card))]'
          : tint === 'personal'
            ? 'bg-[color-mix(in_srgb,var(--personal)_8%,var(--card))]'
            : 'bg-[color-mix(in_srgb,var(--warning)_9%,var(--card))]',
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
        {title}
      </h3>
      <dl className="mt-2 space-y-2">
        {rows.map((row) => (
          <div key={row.key} data-testid={`${testId}-${row.key}`}>
            <dt className="text-xs font-medium text-muted-foreground">{row.label}</dt>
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
                  className="inline-flex min-h-11 items-center underline underline-offset-4"
                >
                  <span className="sr-only">
                    {t('list.view', { category: title, period: row.label })}{' '}
                  </span>
                  <MoneyText
                    cents={row.cents}
                    peek={false}
                    className="text-[1.0625rem] font-semibold"
                  />
                </Link>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
