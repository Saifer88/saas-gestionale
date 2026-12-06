import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { useLocale } from '@/i18n'
import { formatMonth } from '@/lib/dates'
import { OverviewHelp } from './parts'

interface PeriodSwitcherProps {
  /** Months from the current one (0 = this month, −1 = last month). */
  offset: number
  /** First day of the selected month. */
  month: Date
  onChange: (offset: number) => void
}

/**
 * Month stepper (Swift `monthSelectorControls`): ‹ month › and "Oggi". The new period is
 * announced politely to screen readers.
 */
export function PeriodSwitcher({ offset, month, onChange }: PeriodSwitcherProps) {
  const { t } = useTranslation('overview')
  const locale = useLocale()
  const label = formatMonth(month, locale)
  return (
    <section aria-label={t('period.label')} data-testid="overview-period" className="min-w-0">
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0 rounded-xl"
          aria-label={t('period.previous')}
          data-testid="period-previous"
          onClick={() => {
            onChange(offset - 1)
          }}
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Button>
        <p
          data-testid="period-label"
          className="min-w-0 flex-1 truncate text-center font-display text-xl font-semibold capitalize"
        >
          {label}
        </p>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0 rounded-xl"
          aria-label={t('period.next')}
          data-testid="period-next"
          onClick={() => {
            onChange(offset + 1)
          }}
        >
          <ChevronRight className="size-5" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-11 shrink-0 px-3 text-link"
          disabled={offset === 0}
          data-testid="period-today"
          onClick={() => {
            onChange(0)
          }}
        >
          {t('period.today')}
        </Button>
        <OverviewHelp
          section={t('period.label')}
          title={t('period.helpTitle')}
          description={t('period.help')}
        />
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {t('period.announce', { month: label })}
      </p>
    </section>
  )
}
