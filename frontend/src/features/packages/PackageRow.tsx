import { Check, ChevronRight, Euro } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { LessonPackage } from '@/api/types'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { formatDay } from '@/lib/dates'
import { useAmountFormatter } from '@/privacy/usePrivacy'
import { isExhausted, isExpiredAt, remaining } from './domain/status'

/** Marks detail entries opened from the list, so "back" can pop instead of pushing. */
const LIST_STATE = { fromList: true }

interface PackageRowProps {
  pkg: LessonPackage
  clientName: string
  serviceName: string
  to: string
  now: Date
  selected?: boolean
  /** Route fade (mobile: list → detail is a page change). */
  viewTransition?: boolean
}

/** Status badges of a package: "Scaduto" (last day passed), "Esaurito" (no lessons left). */
export function PackageBadges({ pkg, now }: { pkg: LessonPackage; now: Date }) {
  const { t } = useTranslation('packages')
  const expired = isExpiredAt(pkg, now)
  const exhausted = isExhausted(pkg)
  if (!expired && !exhausted) return null
  return (
    <span className="flex flex-wrap gap-1.5">
      {expired && (
        <span className="rounded-full px-2 py-0.5 text-xs font-semibold text-warning ring-1 ring-warning/50 ring-inset">
          {t('row.expired')}
        </span>
      )}
      {exhausted && (
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
          {t('row.exhausted')}
        </span>
      )}
    </span>
  )
}

/** Residual lessons ("6/10 residue", success tone) or "A tempo". */
export function PackageResidue({
  pkg,
  onAccent = false,
  className,
}: {
  pkg: LessonPackage
  /** On the selected (accent) row: the success tint is not AA there, use the text colour. */
  onAccent?: boolean
  className?: string
}) {
  const { t } = useTranslation('packages')
  const left = remaining(pkg)
  if (left === null) {
    return <span className={cn('text-sm font-medium text-link', className)}>{t('row.time')}</span>
  }
  return (
    <span
      className={cn(
        'tabular text-[0.9375rem] font-semibold',
        left <= 0
          ? 'text-muted-foreground'
          : onAccent
            ? 'text-success lg:text-foreground'
            : 'text-success',
        className,
      )}
    >
      <span aria-hidden="true">
        {t('row.residue', { remaining: left, capacity: pkg.capacity })}
      </span>
      <span className="sr-only">
        {t('row.residueLabel', { remaining: left, capacity: pkg.capacity })}
      </span>
    </span>
  )
}

/** One row of the Pacchetti list: Swift `PackageSummaryRow` + service and status badges. */
export function PackageRow({
  pkg,
  clientName,
  serviceName,
  to,
  now,
  selected = false,
  viewTransition,
}: PackageRowProps) {
  const { t } = useTranslation('packages')
  const locale = useLocale()
  const formatAmount = useAmountFormatter()
  const expired = isExpiredAt(pkg, now)
  return (
    <li className="group">
      <Link
        to={to}
        state={LIST_STATE}
        viewTransition={viewTransition}
        aria-current={selected ? 'page' : undefined}
        data-testid="package-row"
        className={cn(
          'flex items-center gap-3 pl-4 outline-none select-none',
          'transition-colors duration-150 active:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          'relative lg:mx-2 lg:rounded-xl lg:pl-3 lg:hover:bg-accent/60',
          selected &&
            'lg:bg-accent lg:hover:bg-accent lg:before:absolute lg:before:inset-y-3 lg:before:left-0 lg:before:w-[3px] lg:before:rounded-full lg:before:bg-primary',
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3 border-b py-3 pr-4 group-last:border-b-0 lg:border-b-0 lg:pr-3">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="truncate text-[1.0625rem] leading-snug font-medium lg:text-[0.9375rem]">
                {clientName}
              </p>
              <PackageResidue pkg={pkg} onAccent={selected} className="shrink-0" />
            </div>
            <p className="truncate text-sm text-muted-foreground">{serviceName}</p>
            <p className="tabular truncate text-[0.8125rem] text-muted-foreground">
              {t('row.purchase', {
                date: formatDay(pkg.purchasedOn, locale),
                price: formatAmount(pkg.priceCents),
              })}
            </p>
            <p
              className={cn(
                'tabular truncate text-[0.8125rem]',
                expired ? 'font-medium text-warning' : 'text-muted-foreground',
              )}
            >
              {pkg.expiresOn
                ? t('row.expiry', { date: formatDay(pkg.expiresOn, locale) })
                : t('row.noExpiry')}
            </p>
            <PackageBadges pkg={pkg} now={now} />
          </div>
          <span
            role="img"
            aria-label={pkg.paid ? t('payment.paid') : t('payment.unpaid')}
            className={cn(
              'grid size-7 shrink-0 place-items-center rounded-full',
              pkg.paid
                ? 'bg-success text-success-foreground'
                : 'border-2 border-warning bg-card text-warning',
            )}
          >
            {pkg.paid ? (
              <Check className="size-4" strokeWidth={3} aria-hidden="true" />
            ) : (
              <Euro className="size-4" strokeWidth={2.25} aria-hidden="true" />
            )}
          </span>
          <ChevronRight
            className="size-4 shrink-0 text-muted-foreground/70 lg:hidden"
            aria-hidden="true"
          />
        </div>
      </Link>
    </li>
  )
}
