import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { LessonPackage, Uuid } from '@/api/types'
import { Button } from '@/components/ui/button'
import { isAvailable } from '@/features/packages/domain/status'
import { PackageUsageGrid } from '@/features/packages/PackageUsageGrid'
import { usePackages } from '@/features/packages/usePackages'
import { useLocale } from '@/i18n'
import { formatDay, toLocalDate } from '@/lib/dates'
import { CARD, SectionTitle } from './parts'

const ROW =
  'flex min-h-11 items-center justify-between gap-2 rounded-xl px-4 py-2 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring'

/** Active packages in expiry order, one group per client (first group = earliest expiry). */
function byClient(packages: readonly LessonPackage[]): LessonPackage[][] {
  const groups = new Map<Uuid, LessonPackage[]>()
  for (const pkg of packages) groups.set(pkg.clientId, [...(groups.get(pkg.clientId) ?? []), pkg])
  return [...groups.values()]
}

export function ActivePackagesCard({
  now,
  clientName,
}: {
  now: Date
  clientName: (id: Uuid) => string | undefined
}) {
  const { t } = useTranslation(['overview', 'common', 'packages'])
  const packages = usePackages()
  const locale = useLocale()
  const [expanded, setExpanded] = useState(false)
  const today = toLocalDate(now)
  const active = packages.data
    ?.filter(
      (pkg) =>
        pkg.kind === 'LESSONS' && pkg.purchasedOn.slice(0, 10) <= today && isAvailable(pkg, now),
    )
    .sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999'))
  const groups = active ? byClient(active) : []
  // Tells apart the packages of one client (services load only when settling, not here).
  const packageName = (pkg: LessonPackage) =>
    `${t('packages:detail.titleLessons', { count: pkg.capacity })} · ${formatDay(pkg.purchasedOn, locale)}`
  return (
    <section aria-labelledby="active-packages-title">
      <SectionTitle
        id="active-packages-title"
        trailing={!!active?.length && <span className="text-sm tabular-nums">{active.length}</span>}
      >
        {t('activePackages.title')}
      </SectionTitle>
      <div className={CARD}>
        {packages.isError ? (
          <div className="p-3 text-sm" role="alert">
            {t('activePackages.error')}
            <Button variant="link" onClick={() => void packages.refetch()}>
              {t('common:actions.retry')}
            </Button>
          </div>
        ) : !groups.length ? (
          <p className="p-4 text-sm text-muted-foreground">
            {packages.isPending ? t('common:status.loading') : t('activePackages.empty')}
          </p>
        ) : (
          <>
            <ul className="divide-y">
              {(expanded ? groups : groups.slice(0, 3)).map(([first, ...others]) => {
                if (!first) return null
                const group = [first, ...others]
                const name = clientName(first.clientId) ?? t('unknownClient')
                return (
                  <li key={first.clientId}>
                    {group.length === 1 ? (
                      <Link to={`/pacchetti/${first.id}`} className={ROW}>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{name}</span>
                          <PackageUsageGrid pkg={first} size="md" className="mt-2" />
                        </span>
                        <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                      </Link>
                    ) : (
                      <div className="py-1">
                        <h3
                          id={`active-packages-${first.clientId}`}
                          className="truncate px-4 pt-1 font-medium"
                        >
                          {name}
                        </h3>
                        <ul aria-labelledby={`active-packages-${first.clientId}`}>
                          {group.map((pkg) => (
                            <li key={pkg.id}>
                              <Link to={`/pacchetti/${pkg.id}`} className={ROW}>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm text-muted-foreground">
                                    {packageName(pkg)}
                                  </span>
                                  <PackageUsageGrid pkg={pkg} size="md" className="mt-1.5" />
                                </span>
                                <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            {groups.length > 3 && (
              <Button
                variant="link"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? t('unpaid.showLess') : t('unpaid.showAll', { count: groups.length })}
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  )
}
