import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { agendaKeys, listSessions } from '@/api/agenda'
import { listPackages, packageKeys } from '@/api/packages'
import type { ClientDetail } from '@/api/types'
import { useNow } from '@/features/agenda/useNow'
import { availableLessons, isAvailable, isExpiredAt } from '@/features/packages/domain/status'
import { useLocale } from '@/i18n'
import { formatDateTime, formatDay, formatLocalDateTime, toLocalDate } from '@/lib/dates'
import { BalanceSummary } from './BalanceSummary'

function Fact({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <dt className="mb-1 text-sm text-muted-foreground">{title}</dt>
      <dd className="text-[0.9375rem] font-medium">{children}</dd>
    </div>
  )
}

export function ClientSnapshot({ client }: { client: ClientDetail }) {
  const { t } = useTranslation(['clients', 'common', 'packages'])
  const locale = useLocale()
  const now = useNow()
  const today = toLocalDate(now)
  const filter = { clientId: client.id, from: today }
  const sessions = useQuery({
    queryKey: agendaKeys.sessionList(filter),
    queryFn: ({ signal }) => listSessions(filter, signal),
  })
  const packages = useQuery({
    queryKey: packageKeys.list(client.id),
    queryFn: ({ signal }) => listPackages(client.id, signal),
  })
  // The endpoint returns sessions newest first.
  const start = formatLocalDateTime(now)
  const next = sessions.data?.findLast(
    (s) => (s.status === 'PLANNED' || s.status === 'PROVISIONAL') && s.startDate >= start,
  )
  const assignedId = next?.participants.find((p) => p.clientId === client.id)?.packageId
  const owned = packages.data?.filter((p) => p.purchasedOn.slice(0, 10) <= today)
  const pkg =
    owned?.find((p) => p.id === assignedId) ??
    owned?.find((p) => p.id === client.preferredPackageId && isAvailable(p, now)) ??
    owned?.find((p) => isAvailable(p, now)) ??
    owned?.[0]
  const loading = t('common:status.loading')
  const unavailable = t('detail.unavailable')
  const linkStyle = 'text-link underline underline-offset-4'

  return (
    <dl
      aria-label={t('detail.snapshot.label')}
      className="grid divide-y rounded-2xl border bg-card @min-[640px]:grid-cols-3 @min-[640px]:divide-x @min-[640px]:divide-y-0"
    >
      <Fact title={t('detail.snapshot.next')}>
        {sessions.isPending ? (
          loading
        ) : sessions.isError ? (
          unavailable
        ) : next ? (
          <Link
            className={linkStyle}
            to={`/agenda?${new URLSearchParams({
              vista: 'giorno',
              data: next.startDate.slice(0, 10),
              sessione: next.id,
            }).toString()}`}
          >
            {formatDateTime(next.startDate, locale)} · {t(`common:sessionStatus.${next.status}`)}
          </Link>
        ) : (
          t('detail.snapshot.noSession')
        )}
      </Fact>
      <Fact title={t('detail.snapshot.package')}>
        {packages.isPending ? (
          loading
        ) : packages.isError ? (
          unavailable
        ) : pkg ? (
          <Link className={linkStyle} to={`/pacchetti/${encodeURIComponent(pkg.id)}`}>
            {pkg.kind === 'LESSONS'
              ? availableLessons(pkg)
              : pkg.expiresOn
                ? t('packages:label.timeUntil', { date: formatDay(pkg.expiresOn, locale) })
                : t('packages:label.timeOpen')}
            {isExpiredAt(pkg, now) && <> · {t('detail.snapshot.expired')}</>}
          </Link>
        ) : (
          t('detail.snapshot.noPackage')
        )}
      </Fact>
      <Fact title={t('detail.sections.balance')}>
        <BalanceSummary
          balanceCents={client.balanceCents}
          unpaidLessonCount={client.unpaidLessonCount}
        />
      </Fact>
    </dl>
  )
}
