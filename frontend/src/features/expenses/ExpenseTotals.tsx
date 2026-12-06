import { useTranslation } from 'react-i18next'
import { MoneyText } from '@/components/app/MoneyText'
import { Skeleton } from '@/components/ui/skeleton'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { formatMonth } from '@/lib/dates'
import type { ExpenseSummary } from './domain/totals'

interface ExpenseTotalsProps {
  /** `undefined` while the list loads. */
  summary: ExpenseSummary | undefined
  now?: Date
  className?: string
}

/**
 * Totals card (Swift `ExpensesView` top section): business expenses, personal expenses and
 * tax payments, each with the current month and the year up to the end of the current month.
 */
export function ExpenseTotals({ summary, now = new Date(), className }: ExpenseTotalsProps) {
  const { t } = useTranslation('expenses')
  const locale = useLocale()
  return (
    <section aria-labelledby="expense-totals-title" className={cn('space-y-2', className)}>
      <div className="rounded-2xl border bg-card p-3 shadow-card">
        <div className="flex items-baseline justify-between gap-3 px-1 pt-0.5 pb-2.5">
          <h2 id="expense-totals-title" className="text-[0.9375rem] font-semibold">
            {t('totals.label')}
          </h2>
          <p className="text-sm text-muted-foreground first-letter:uppercase">
            {formatMonth(now, locale)}
          </p>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-3">
          <TotalsColumn
            testId="expense-totals-business"
            title={t('totals.business')}
            month={summary?.business.month}
            year={summary?.business.year}
            tint="business"
          />
          <TotalsColumn
            testId="expense-totals-personal"
            title={t('totals.personal')}
            month={summary?.personal.month}
            year={summary?.personal.year}
            tint="personal"
          />
          <TotalsColumn
            testId="expense-totals-tax"
            title={t('totals.taxPayments')}
            month={summary?.taxPayments.month}
            year={summary?.taxPayments.year}
            tint="tax"
          />
        </div>
      </div>
      <p className="px-1 text-sm leading-snug text-muted-foreground">{t('totals.footer')}</p>
    </section>
  )
}

interface TotalsColumnProps {
  testId: string
  title: string
  month: number | undefined
  year: number | undefined
  tint: 'business' | 'personal' | 'tax'
}

function TotalsColumn({ testId, title, month, year, tint }: TotalsColumnProps) {
  const { t } = useTranslation('expenses')
  const rows = [
    { key: 'month', label: t('totals.month'), cents: month },
    { key: 'year', label: t('totals.year'), cents: year },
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
          tint === 'business' ? 'text-link' : tint === 'personal' ? 'text-personal' : 'text-warning',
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
                <MoneyText cents={row.cents} className="text-[1.0625rem] font-semibold" />
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
