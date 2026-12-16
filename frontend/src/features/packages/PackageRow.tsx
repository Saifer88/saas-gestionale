import { CalendarClock, ChevronRight, Euro, ShoppingBag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { LessonPackage } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { formatDay } from '@/lib/dates'
import {
  availableLessons,
  isExhausted,
  isExpiredAt,
  packagePayment,
  remaining,
} from './domain/status'
import { PackageUsageGrid } from './PackageUsageGrid'
import { CompactPackageBadge } from '@/features/agenda/SessionCard'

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
}

/** Status badges of a package: "Scaduto" (last day passed), "Esaurito" (no lessons left). */
export function PackageBadges({ pkg, now }: { pkg: LessonPackage; now: Date }) {
  const { t } = useTranslation('packages')
  const expired = isExpiredAt(pkg, now)
  const exhausted = isExhausted(pkg)
  if (!expired && !exhausted) return null
  return (
    <span className="flex shrink-0 flex-wrap gap-1.5">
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

/** Remaining lessons (independent of payment) or a time pass. */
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
      {availableLessons(pkg)}
    </span>
  )
}

/**
 * One row of the Pacchetti list, with the conventions of the agenda: client and status badges
 * on top, then the service, one square per lesson (completed ones in lesson blue) beside the agenda's
 * lessons-left pill,
 * the price on the right edge, with the lessons bought (a property of the
 * package, like its price) and the orange € circle while unpaid. Purchase date and expiry
 * (only when there is one) close the row, each with its own icon.
 */
export function PackageRow({
  pkg,
  clientName,
  serviceName,
  to,
  now,
  selected = false,
}: PackageRowProps) {
  const { t } = useTranslation('packages')
  const locale = useLocale()
  const expired = isExpiredAt(pkg, now)
  const meta = 'inline-flex items-center gap-1'
  const icon = 'size-3.5 shrink-0'
  return (
    <li className="group">
      <Link
        to={to}
        state={LIST_STATE}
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
        <div className="flex min-w-0 flex-1 items-start gap-3 border-b py-3 pr-4 group-last:border-b-0 lg:border-b-0 lg:pr-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex min-w-0 items-center gap-2">
              <p className="truncate text-[1.0625rem] leading-snug font-medium lg:text-[0.9375rem]">
                {clientName}
              </p>
              <PackageBadges pkg={pkg} now={now} />
            </div>
            <p className="truncate text-sm text-muted-foreground">{serviceName}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <PackageUsageGrid pkg={pkg} size="md" legend={false} />
              {/* The agenda's lessons-left pill; payment is shown by the price on the right. */}
              <CompactPackageBadge
                text={availableLessons(pkg)}
                payment=""
                quantity={availableLessons(pkg)}
                paid={null}
                pkg={pkg}
              />
            </div>
            <p className="tabular flex flex-wrap gap-x-3 gap-y-0.5 text-[0.8125rem] text-muted-foreground">
              <span className={meta}>
                <ShoppingBag className={icon} aria-hidden="true" />
                <span className="sr-only">{t('row.purchasedOnLabel')}</span>
                {formatDay(pkg.purchasedOn, locale)}
              </span>
              {pkg.expiresOn && (
                <span className={cn(meta, expired && 'font-medium text-warning')}>
                  <CalendarClock className={icon} aria-hidden="true" />
                  {t('row.expiry', { date: formatDay(pkg.expiresOn, locale) })}
                </span>
              )}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5">
            <MoneyText cents={pkg.priceCents} peek={false} className="text-[0.9375rem] font-medium" />
            {pkg.kind === 'LESSONS' && (
              <span className="tabular text-[0.8125rem] text-muted-foreground">
                {t('row.lessonsBought', { count: pkg.capacity })}
              </span>
            )}
            {!pkg.paid && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-warning">
                <span
                  aria-hidden="true"
                  className="grid size-4 shrink-0 place-items-center rounded-full border-[1.5px] border-warning"
                >
                  <Euro className="size-2.5" strokeWidth={2.5} />
                </span>
                <span className="sr-only">{packagePayment(pkg)}</span>
                <span aria-hidden="true">{t('row.unpaid')}</span>
              </span>
            )}
          </div>
          <ChevronRight
            className="mt-1 size-4 shrink-0 text-muted-foreground/70 lg:hidden"
            aria-hidden="true"
          />
        </div>
      </Link>
    </li>
  )
}
