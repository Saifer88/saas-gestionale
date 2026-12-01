import { ChevronDown, Circle } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MoneyText } from '@/components/app/MoneyText'
import { cn } from '@/lib/cn'
import { useAmountsHidden } from '@/privacy/usePrivacy'
import { whitePercent, type AccountingTotals } from './domain/totals'

interface PeriodTotalsProps {
  totals: AccountingTotals
  /** False when the amounts can't be computed (sessions without participants): not shown. */
  available?: boolean
  summaryState?: 'loading' | 'error' | 'ready'
  /** Visible sessions. */
  count: number
  /** PLANNED + COMPLETED minutes. */
  minutes: number
  /** Desktop panel (always open) or mobile collapsible card. */
  variant: 'panel' | 'card'
  className?: string
}

/**
 * Swift `percentageBar`: white/black share of the total, empty when the total is 0. While amounts
 * are hidden the proportion would leak magnitudes: a neutral, decorative bar keeps the layout.
 */
function RatioBar({ totals, className }: { totals: AccountingTotals; className?: string }) {
  const { t } = useTranslation('agenda')
  const hidden = useAmountsHidden()
  const white = whitePercent(totals)
  if (hidden) {
    return (
      <div
        aria-hidden="true"
        data-testid="totals-ratio-hidden"
        className={cn(
          'h-2 rounded-full bg-muted ring-1 ring-muted-foreground/50 ring-inset',
          className,
        )}
      />
    )
  }
  return (
    <div
      role="img"
      aria-label={
        totals.total > 0 ? t('totals.ratio', { white, black: 100 - white }) : t('totals.noRatio')
      }
      data-testid="totals-ratio"
      className={cn(
        'flex h-2 overflow-hidden rounded-full ring-1 ring-muted-foreground/50 ring-inset',
        totals.total > 0 ? 'bg-[#111111]' : 'bg-muted',
        className,
      )}
    >
      {totals.total > 0 && (
        <span
          className="h-full bg-white transition-[width] duration-300 ease-out motion-reduce:transition-none"
          style={{ width: `${String(white)}%` }}
        />
      )}
    </div>
  )
}

function TotalsRows({ totals }: { totals: AccountingTotals }) {
  const { t } = useTranslation('agenda')
  return (
    <dl className="space-y-1">
      <div className="flex items-baseline justify-between gap-6">
        <dt className="text-[0.9375rem] font-semibold">{t('totals.total')}</dt>
        <dd>
          <MoneyText cents={totals.total} className="font-semibold" />
        </dd>
      </div>
      <div className="flex items-baseline justify-between gap-6 text-sm">
        <dt className="flex items-center gap-1.5 text-muted-foreground">
          <Circle className="size-3" aria-hidden="true" />
          {t('totals.white')}
        </dt>
        <dd>
          <MoneyText cents={totals.white} />
        </dd>
      </div>
      <div className="flex items-baseline justify-between gap-6 text-sm">
        <dt className="flex items-center gap-1.5 text-muted-foreground">
          <Circle className="size-3 fill-current" aria-hidden="true" />
          {t('totals.black')}
        </dt>
        <dd>
          <MoneyText cents={totals.black} />
        </dd>
      </div>
    </dl>
  )
}

/**
 * Period totals (Swift `totalsSummary`): "N appuntamenti · X h Y min", Totale, Bianco, Nero and
 * the ratio bar. On phones a collapsible card showing the summary and the total when closed.
 */
export function PeriodTotals({
  totals,
  available = true,
  summaryState = 'ready',
  count,
  minutes,
  variant,
  className,
}: PeriodTotalsProps) {
  const { t } = useTranslation('agenda')
  const id = useId()
  const [open, setOpen] = useState(false)
  if (summaryState !== 'ready') {
    return (
      <section
        aria-label={t('totals.label')}
        data-testid="period-totals"
        className={cn(
          'text-sm text-muted-foreground',
          variant === 'panel' ? 'w-60 shrink-0 text-right' : 'rounded-2xl border px-4 py-3',
          className,
        )}
      >
        <p role="status">
          {t(summaryState === 'error' ? 'totals.summaryUnavailable' : 'totals.summaryLoading')}
        </p>
      </section>
    )
  }
  const summary = t('totals.summary', {
    count,
    hours: Math.floor(minutes / 60),
    minutes: minutes % 60,
  })

  if (variant === 'panel') {
    return (
      <section
        aria-label={t('totals.label')}
        data-testid="period-totals"
        className={cn('w-60 shrink-0 space-y-2', className)}
      >
        <p className="tabular text-right text-xs text-muted-foreground">{summary}</p>
        {available ? (
          <>
            <TotalsRows totals={totals} />
            <RatioBar totals={totals} />
          </>
        ) : (
          <p className="text-right text-sm text-muted-foreground">{t('totals.unavailable')}</p>
        )}
      </section>
    )
  }

  return (
    <section
      aria-label={t('totals.label')}
      data-testid="period-totals"
      className={cn('rounded-2xl border bg-card shadow-card', className)}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-body`}
        onClick={() => {
          setOpen((value) => !value)
        }}
        className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="min-w-0 flex-1">
          <span className="tabular block truncate text-sm text-muted-foreground">{summary}</span>
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-sm font-medium text-muted-foreground">{t('totals.total')}</span>
          {available ? (
            <MoneyText cents={totals.total} peek={false} className="font-semibold" />
          ) : (
            <span
              className="font-semibold text-muted-foreground"
              aria-label={t('totals.unavailable')}
            >
              –
            </span>
          )}
        </span>
        <ChevronDown
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out motion-reduce:transition-none',
            open && 'rotate-180',
          )}
          aria-hidden="true"
        />
      </button>
      <div id={`${id}-body`} hidden={!open} className="space-y-3 border-t px-4 pt-3 pb-4">
        {available ? (
          <>
            <TotalsRows totals={totals} />
            <RatioBar totals={totals} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t('totals.unavailable')}</p>
        )}
      </div>
    </section>
  )
}
