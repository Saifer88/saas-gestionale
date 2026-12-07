import {
  AlertTriangle,
  CalendarCheck,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Layers,
  PackageX,
  Wallet,
} from 'lucide-react'
import { addMinutes } from 'date-fns'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { isApiRequestError, NetworkError } from '@/api/http'
import type { LessonPackage, SessionDetail } from '@/api/types'
import { EmptyState } from '@/components/app/EmptyState'
import { MoneyText } from '@/components/app/MoneyText'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { paymentMethodLabel } from '@/features/agenda/domain/payment'
import { PaidToggle } from '@/features/agenda/SessionCard'
import { sessionStatusLabel } from '@/features/agenda/domain/status'
import { SectionCard } from '@/features/clients/ClientSections'
import { useLocale } from '@/i18n'
import { formatDay, formatTime, parseLocalDateTime } from '@/lib/dates'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { isExpiredAt, remaining } from './domain/status'
import { useBriefFeedback } from '@/features/agenda/feedback'
import { PackageBadges, PackageResidue } from './PackageRow'
import {
  usePackage,
  usePackageFilterSearch,
  usePackageNames,
  usePackageSessions,
  PACKAGE_PARAM,
  useUpdatePackage,
} from './usePackages'

interface ListState {
  fromList?: boolean
}

/** Mobile "back to Pacchetti": pops when we came from the list, otherwise goes up to it. */
function BackToList() {
  const { t } = useTranslation('packages')
  const navigate = useNavigate()
  const location = useLocation()
  const filterSearch = usePackageFilterSearch()
  return (
    <Button
      variant="ghost"
      className="-ml-1 gap-0.5 px-2 text-link"
      onClick={() => {
        if ((location.state as ListState | null)?.fromList) void navigate(-1)
        else void navigate(`/pacchetti${filterSearch}`, { replace: true })
      }}
    >
      <ChevronLeft className="size-6" aria-hidden="true" />
      {t('backToList')}
    </Button>
  )
}

function DetailSkeleton() {
  const { t } = useTranslation('common')
  return (
    <div role="status" aria-live="polite" className="mx-auto max-w-[1200px] px-4 pt-4 lg:px-8">
      <span className="sr-only">{t('status.loading')}</span>
      <div aria-hidden="true" className="space-y-2.5">
        <Skeleton className="h-7 w-2/3 rounded-full" />
        <Skeleton className="h-4 w-1/3 rounded-full" />
      </div>
      <div aria-hidden="true" className="mt-8 grid gap-4 lg:grid-cols-2">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-48 rounded-2xl" />
        ))}
      </div>
    </div>
  )
}

/** `/pacchetti/:packageId`: Swift `PackageDetailView` (counters, details, uses, bookings). */
export function PackageDetailPage() {
  const { t } = useTranslation(['packages', 'common'])
  const { packageId } = useParams()
  const isDesktop = useIsDesktop()
  const detail = usePackage(packageId)
  const back = isDesktop ? undefined : <BackToList />

  if (detail.isPending) {
    return (
      <>
        <PageHeader title={t('title')} leading={back} />
        <DetailSkeleton />
      </>
    )
  }
  if (detail.isError) {
    const notFound = isApiRequestError(detail.error) && detail.error.status === 404
    return (
      <>
        <PageHeader title={t('title')} leading={back} />
        <EmptyState
          icon={notFound ? PackageX : AlertTriangle}
          title={notFound ? t('common:errors.unavailable') : t('detail.loadError')}
          description={
            notFound
              ? t('detail.notFoundBody')
              : detail.error instanceof NetworkError
                ? t('common:errors.network')
                : t('common:errors.generic')
          }
          action={
            notFound ? undefined : (
              <Button variant="outline" onClick={() => void detail.refetch()}>
                {t('common:actions.retry')}
              </Button>
            )
          }
        />
      </>
    )
  }
  return <PackageDetailContent key={detail.data.id} pkg={detail.data} back={back} />
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-10 items-baseline justify-between gap-4 py-2">
      <dt className="shrink-0 text-[0.9375rem] text-muted-foreground">{label}</dt>
      <dd className="tabular min-w-0 text-right text-[0.9375rem] break-words">{children}</dd>
    </div>
  )
}

function UsageBar({ pkg }: { pkg: LessonPackage }) {
  const { t } = useTranslation('packages')
  const capacity = Math.max(1, pkg.capacity)
  const used = Math.min(pkg.usedCredits, capacity)
  const percent = Math.round((used / capacity) * 100)
  return (
    <div
      role="progressbar"
      aria-label={t('detail.progressLabel')}
      aria-valuemin={0}
      aria-valuemax={capacity}
      aria-valuenow={used}
      aria-valuetext={t('row.residueLabel', { remaining: remaining(pkg) ?? 0, capacity })}
      className="h-2.5 overflow-hidden rounded-full bg-muted"
    >
      <div
        className="data-bar data-bar-segment h-full rounded-full bg-success"
        style={{ width: `${String(percent)}%` }}
      />
    </div>
  )
}

function sessionDay(session: SessionDetail): string {
  return session.startDate.slice(0, 10)
}

function SessionLinkRow({ session, serviceName }: { session: SessionDetail; serviceName: string }) {
  const locale = useLocale()
  const start = parseLocalDateTime(session.startDate)
  const end = start ? addMinutes(start, session.durationMinutes) : null
  const time = start && end ? `${formatTime(start)}–${formatTime(end)}` : ''
  const to = `/agenda?${new URLSearchParams({ data: sessionDay(session), sessione: session.id }).toString()}`
  return (
    <li>
      <Link
        to={to}
        data-testid="package-session"
        className="-mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring active:bg-accent"
      >
        <div className="min-w-0 flex-1">
          <p className="tabular text-[0.9375rem] font-medium">
            {formatDay(session.startDate, locale)}
            <span className="font-normal text-muted-foreground"> · {time}</span>
          </p>
          <p className="truncate text-sm text-muted-foreground">
            {serviceName} · {sessionStatusLabel(session.status)}
          </p>
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
      </Link>
    </li>
  )
}

function PackageDetailContent({ pkg, back }: { pkg: LessonPackage; back: ReactNode }) {
  const { t } = useTranslation(['packages', 'common'])
  const locale = useLocale()
  const names = usePackageNames()
  const sessions = usePackageSessions(pkg.id)
  const editor = useSearchParamSheet(PACKAGE_PARAM)
  const update = useUpdatePackage()
  const [paymentResult, setPaymentResult] = useBriefFeedback<string>()
  const [now] = useState(() => new Date())

  const clientName = names.clientName(pkg.clientId)
  const serviceName = names.serviceName(pkg.serviceId)
  const expired = isExpiredAt(pkg, now)
  const chronological = (sessions.data ?? [])
    .slice()
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
  const uses = chronological.filter((session) => session.status === 'COMPLETED')
  const bookings = chronological.filter(
    (session) => session.status === 'PLANNED' || session.status === 'PROVISIONAL',
  )
  const sessionName = (session: SessionDetail) =>
    session.serviceId ? names.serviceName(session.serviceId) : serviceName

  const sessionList = (list: SessionDetail[], empty: string, testId: string) => {
    if (sessions.isPending) {
      return (
        <div role="status" aria-live="polite" className="space-y-2">
          <span className="sr-only">{t('common:status.loading')}</span>
          <Skeleton className="h-12 rounded-xl" />
          <Skeleton className="h-12 rounded-xl" />
        </div>
      )
    }
    if (sessions.isError) {
      return (
        <p role="alert" className="text-[0.9375rem] text-destructive">
          {t('detail.sessionsError')}
        </p>
      )
    }
    if (list.length === 0) {
      return <p className="py-1 text-[0.9375rem] text-muted-foreground">{empty}</p>
    }
    return (
      <ul className="divide-y" data-testid={testId}>
        {list.map((session) => (
          <SessionLinkRow key={session.id} session={session} serviceName={sessionName(session)} />
        ))}
      </ul>
    )
  }

  return (
    <article aria-labelledby="package-title">
      <PageHeader
        title={
          pkg.kind === 'LESSONS'
            ? t('detail.titleLessons', { count: pkg.capacity })
            : t('detail.titleTime')
        }
        titleId="package-title"
        leading={back}
        subtitle={
          <span className="flex flex-wrap items-baseline gap-x-1.5">
            <Link
              to={`/clienti/${encodeURIComponent(pkg.clientId)}`}
              className="font-medium text-link underline-offset-4 outline-none hover:underline focus-visible:underline"
            >
              {clientName}
            </Link>
            <span aria-hidden="true">·</span>
            <span>{serviceName}</span>
            <span aria-hidden="true">·</span>
            <span>{t(`common:packageKinds.${pkg.kind}`)}</span>
          </span>
        }
        actions={
          <Button
            variant="ghost"
            className="px-3 font-semibold text-link"
            onClick={() => {
              editor.open('edit')
            }}
          >
            {t('common:actions.edit')}
          </Button>
        }
      />
      <div className="@container mx-auto max-w-[1200px] px-4 pb-6 lg:px-8">
        <div className="grid gap-4 @min-[720px]:grid-cols-2">
          <SectionCard
            title={t('detail.sections.summary')}
            icon={Layers}
            tone="text-link"
            testId="package-summary"
          >
            <div className="space-y-3 rounded-xl bg-muted px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <PackageResidue pkg={pkg} className="text-lg" />
                <PackageBadges pkg={pkg} now={now} />
              </div>
              {pkg.kind === 'LESSONS' ? (
                <UsageBar pkg={pkg} />
              ) : (
                <p className="text-sm text-muted-foreground">{t('detail.unlimited')}</p>
              )}
            </div>
            <dl className="mt-2 divide-y">
              <InfoRow label={t('detail.rows.used')}>{pkg.usedCredits}</InfoRow>
              <InfoRow
                label={
                  pkg.kind === 'TIME' ? t('detail.rows.startedOn') : t('detail.rows.purchasedOn')
                }
              >
                {formatDay(pkg.purchasedOn, locale)}
              </InfoRow>
              <InfoRow label={t('detail.rows.expiry')}>
                {pkg.expiresOn ? (
                  <span className={expired ? 'font-medium text-warning' : undefined}>
                    {formatDay(pkg.expiresOn, locale)}
                  </span>
                ) : (
                  t('detail.noExpiry')
                )}
              </InfoRow>
              <InfoRow label={t('detail.rows.price')}>
                <MoneyText cents={pkg.priceCents} className="font-medium" />
              </InfoRow>
              <InfoRow label={t('detail.rows.paymentMethod')}>
                {paymentMethodLabel(pkg.paymentMethod)}
              </InfoRow>
              <InfoRow label={t('detail.rows.paid')}>
                <span className="inline-flex items-center gap-2">
                  {pkg.paid ? t('payment.packagePaid') : t('payment.packageUnpaid')}
                  <PaidToggle
                    participant={pkg}
                    name={clientName}
                    disabled={update.isPending}
                    onToggle={() => {
                      setPaymentResult(null)
                      update.mutate(
                        {
                          id: pkg.id,
                          draft: {
                            purchasedOn: pkg.purchasedOn,
                            priceCents: pkg.priceCents,
                            paid: !pkg.paid,
                            capacity: pkg.capacity,
                            expiresOn: pkg.expiresOn,
                            notes: pkg.notes,
                            paymentMethod: pkg.paymentMethod,
                            black: pkg.black,
                          },
                        },
                        {
                          onSuccess: (saved) => setPaymentResult(t(saved.paid ? 'payment.registered' : 'payment.removed')),
                          onError: (error) => {
                            toast.error(
                              isApiRequestError(error)
                                ? error.message
                                : error instanceof NetworkError
                                  ? t('common:errors.network')
                                  : t('common:errors.generic'),
                            )
                          },
                        },
                      )
                    }}
                  />
                </span>
                <span role="status" className="block">
                  {paymentResult && <span className="agenda-result text-xs">{paymentResult}</span>}
                </span>
              </InfoRow>
              <InfoRow label={t('detail.rows.accounting')}>
                {pkg.black ? t('common:accounting.black') : t('common:accounting.white')}
              </InfoRow>
            </dl>
            {pkg.notes && (
              <div className="mt-2 border-t pt-3">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {t('detail.rows.notes')}
                </p>
                <p className="mt-1 text-[0.9375rem] leading-relaxed break-words whitespace-pre-line">
                  {pkg.notes}
                </p>
              </div>
            )}
          </SectionCard>

          <div className="flex flex-col gap-4">
            <SectionCard
              title={t('detail.sections.uses')}
              icon={CalendarCheck}
              tone="text-success"
              testId="package-uses"
            >
              {sessionList(uses, t('detail.usesEmpty'), 'package-uses-list')}
            </SectionCard>
            <SectionCard
              title={t('detail.sections.bookings')}
              icon={CalendarClock}
              tone="text-warning"
              testId="package-bookings"
            >
              {sessionList(bookings, t('detail.bookingsEmpty'), 'package-bookings-list')}
              <p className="mt-2 text-sm text-muted-foreground">{t('detail.bookingsFooter')}</p>
            </SectionCard>
            <section className="space-y-2">
              <Link
                to={`/clienti/${encodeURIComponent(pkg.clientId)}`}
                className="flex min-h-14 items-center gap-3 rounded-2xl border bg-card px-4 py-3 shadow-card outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring active:bg-accent"
              >
                <Wallet className="size-5 shrink-0 text-link" aria-hidden="true" />
                <span className="flex-1 text-[0.9375rem] font-medium">
                  {t('detail.clientAccount')}
                </span>
                <ChevronRight className="size-4 text-muted-foreground/70" aria-hidden="true" />
              </Link>
              <p className="px-1 text-sm leading-snug text-muted-foreground">
                {t('detail.clientAccountFooter')}
              </p>
            </section>
          </div>
        </div>
      </div>
    </article>
  )
}
