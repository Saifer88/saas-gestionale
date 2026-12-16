import { ChevronRight, ListFilter } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { LessonPackage } from '@/api/types'
import { InfoTip } from '@/components/app/InfoTip'
import { MoneyText } from '@/components/app/MoneyText'
import { cn } from '@/lib/cn'
import { PACKAGE_ISSUES, packagesSummary, type PackageIssue } from './domain/summary'
import { usePackageFilters } from './usePackages'

/**
 * Head of the Pacchetti list, built like the totals of Spese: a titled card with the lessons
 * still to do (booked and free, in the lesson colours) in place of the period switch, then one
 * tile per issue. A tile is a link to the same filter as its chip below (tap again to remove it)
 * and is outlined while active; counts match the list. Tiles with nothing to fix stay, muted.
 */
export function PackagesSummary({
  packages,
  now,
  className,
}: {
  packages: readonly LessonPackage[]
  now: Date
  className?: string
}) {
  const { t } = useTranslation(['packages', 'common'])
  const { issue: activeIssue, modeSearch } = usePackageFilters()
  const summary = packagesSummary(packages, now)
  return (
    <section
      aria-labelledby="packages-summary-title"
      data-testid="packages-summary"
      className={cn('rounded-2xl border bg-card p-3 shadow-card', className)}
    >
      <div className="flex items-baseline justify-between gap-3 px-1 pt-0.5 pb-2">
        <div className="flex items-center gap-1.5">
          <h2 id="packages-summary-title" className="text-[0.9375rem] font-semibold">
            {t('summary.title')}
          </h2>
          <InfoTip
            label={t('common:about', { section: t('summary.title') })}
            title={t('summary.title')}
            description={t('summary.help')}
          />
        </div>
        <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
          {t('summary.active', { count: summary.active })}
        </span>
      </div>
      <div className="px-1 pb-2.5">
        <p className="flex items-baseline gap-2">
          <span className="text-3xl font-semibold tabular-nums">{summary.lessonsLeft}</span>
          <span className="text-sm text-muted-foreground">
            {t('summary.lessonsLeft', { count: summary.lessonsLeft })}
          </span>
        </p>
        {summary.lessonsLeft > 0 && (
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
            <span className="inline-flex items-center gap-1">
              <span
                aria-hidden="true"
                className="size-2.5 rounded-[2px] border-[1.5px] border-lesson-done bg-lesson-booked"
              />
              {t('summary.booked', { count: summary.booked })}
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                aria-hidden="true"
                className="size-2.5 rounded-[2px] border border-input bg-lesson-free"
              />
              {t('summary.free', { count: summary.free })}
            </span>
          </p>
        )}
      </div>
      <ul aria-label={t('summary.issues')} className="grid grid-cols-2 gap-2">
        {PACKAGE_ISSUES.map((issue) => (
          <IssueTile
            key={issue}
            issue={issue}
            count={summary.issues[issue]}
            unpaidCents={summary.unpaidCents}
            active={activeIssue === issue}
            to={modeSearch(activeIssue === issue ? 'active' : issue)}
          />
        ))}
      </ul>
    </section>
  )
}

function IssueTile({
  issue,
  count,
  unpaidCents,
  active,
  to,
}: {
  issue: PackageIssue
  count: number
  unpaidCents: number
  active: boolean
  to: string
}) {
  const { t } = useTranslation('packages')
  const tile = cn(
    'flex min-w-0 flex-col rounded-xl border-2 border-transparent px-2 pt-1.5 pb-0.5 transition-[background-color,border-color] duration-200',
    count > 0 || active
      ? 'bg-[color-mix(in_srgb,var(--warning)_9%,var(--card))]'
      : 'bg-muted',
    active && 'border-warning bg-[color-mix(in_srgb,var(--warning)_18%,var(--card))]',
  )
  const label = (
    <span
      className={cn(
        'text-sm leading-snug font-semibold',
        count > 0 || active ? 'text-warning' : 'text-muted-foreground',
      )}
    >
      {t(`filter.${issue}`)}
    </span>
  )
  const value =
    issue === 'unpaid' && count > 0 ? (
      <MoneyText
        cents={unpaidCents}
        peek={false}
        wholeEuros
        className="min-w-0 truncate text-[0.9375rem] font-semibold tabular-nums"
      />
    ) : (
      <span className="text-[0.9375rem] font-semibold tabular-nums">{count}</span>
    )
  // Nothing to fix and not filtering: a plain tile, no dead link.
  if (count === 0 && !active) {
    return (
      <li className={tile} data-testid={`packages-summary-${issue}`}>
        {label}
        <span className="flex min-h-11 items-center text-muted-foreground">{value}</span>
      </li>
    )
  }
  return (
    <li className="min-w-0" data-testid={`packages-summary-${issue}`}>
      <Link
        to={{ search: to }}
        replace
        aria-current={active ? 'true' : undefined}
        className={cn(
          tile,
          'pressable h-full outline-none focus-visible:ring-2 focus-visible:ring-ring',
        )}
      >
        {label}
        <span className="sr-only">{t(`summary.${issue}`, { count })}</span>
        <span className="flex min-h-11 items-center justify-between gap-1">
          {value}
          {active ? (
            <ListFilter className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
        </span>
      </Link>
    </li>
  )
}
