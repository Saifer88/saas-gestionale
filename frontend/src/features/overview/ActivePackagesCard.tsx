import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { LessonPackage, Uuid } from '@/api/types'
import { Button } from '@/components/ui/button'
import { isAvailable } from '@/features/packages/domain/status'
import { usePackages } from '@/features/packages/usePackages'
import { toLocalDate } from '@/lib/dates'
import { CARD, SectionTitle } from './parts'

function CreditsBar({ pkg }: { pkg: LessonPackage }) {
  const { t } = useTranslation('overview')
  const left = pkg.capacity - pkg.usedCredits
  const segments = [
    { key: 'available', count: Math.max(0, left - pkg.bookedCredits), color: 'bg-success' },
    { key: 'booked', count: pkg.bookedCredits, color: 'bg-primary' },
    { key: 'used', count: pkg.usedCredits, color: 'bg-muted-foreground' },
  ] as const
  return (
    <>
      <span aria-hidden="true" className="data-bar my-2 flex h-2 overflow-hidden rounded-full">
        {segments.map(({ key, count, color }) => (
          <span
            key={key}
            className={`data-bar-segment ${color}`}
            style={{
              width: `${(100 * Math.min(count, key === 'booked' ? left : pkg.capacity)) / pkg.capacity}%`,
            }}
          />
        ))}
      </span>
      <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums text-muted-foreground">
        {segments.map(({ key, count, color }) => (
          <span key={key}>
            <span aria-hidden="true" className={`mr-1 inline-block size-2 rounded-full ${color}`} />
            {t(`activePackages.${key}`, { count })}
          </span>
        ))}
      </span>
      {pkg.bookedCredits > left && (
        <span className="mt-1 block text-xs text-warning">
          {t('activePackages.overbooked', { count: pkg.bookedCredits - left })}
        </span>
      )}
    </>
  )
}

export function ActivePackagesCard({
  now,
  clientName,
}: {
  now: Date
  clientName: (id: Uuid) => string | undefined
}) {
  const { t } = useTranslation(['overview', 'common'])
  const packages = usePackages()
  const [expanded, setExpanded] = useState(false)
  const today = toLocalDate(now)
  const active = packages.data
    ?.filter(
      (pkg) =>
        pkg.kind === 'LESSONS' && pkg.purchasedOn.slice(0, 10) <= today && isAvailable(pkg, now),
    )
    .sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999'))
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
        ) : !active?.length ? (
          <p className="p-4 text-sm text-muted-foreground">
            {packages.isPending ? t('common:status.loading') : t('activePackages.empty')}
          </p>
        ) : (
          <>
            <ul className="divide-y">
              {(expanded ? active : active.slice(0, 3)).map((pkg) => (
                <li key={pkg.id}>
                  <Link
                    to={`/pacchetti/${pkg.id}`}
                    className="flex min-h-11 items-center justify-between gap-2 rounded-xl px-4 py-2 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {clientName(pkg.clientId) ?? t('unknownClient')}
                      </span>
                      <CreditsBar pkg={pkg} />
                    </span>
                    <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
            {active.length > 3 && (
              <Button
                variant="link"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? t('unpaid.showLess') : t('unpaid.showAll', { count: active.length })}
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  )
}
