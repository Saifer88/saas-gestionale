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
 * Totals card (Swift `ExpensesView` top section): "Spese attività" and "Spese personali",
 * each with the current month and the year up to the end of the current month.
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
        <div className="grid grid-cols-2 gap-2.5">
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
  tint: 'business' | 'personal'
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
          : 'bg-[color-mix(in_srgb,var(--personal)_8%,var(--card))]',
      )}
    >
      <h3
        className={cn(
          'text-sm leading-snug font-semibold',
          tint === 'business' ? 'text-link' : 'text-personal',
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
