import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { PageHeader } from '@/components/app/PageHeader'
import { useIsDesktop, useMediaQuery } from '@/lib/useMediaQuery'
import { COMPACT_TABS_QUERY, DEFAULT_PATH, moreSectionsFor } from './sections'

/**
 * `/altro` (mobile "Altro" tab): the sections that do not fit the tab bar. On ≥ lg the
 * sidebar lists every section, so the page redirects to the default one.
 */
export function MorePage() {
  const { t } = useTranslation()
  const isDesktop = useIsDesktop()
  const { session } = useAuth()
  const moreSections = moreSectionsFor(useMediaQuery(COMPACT_TABS_QUERY), session?.role)
  if (isDesktop) return <Navigate to={DEFAULT_PATH} replace />

  return (
    <>
      <PageHeader title={t('more.title')} subtitle={t('more.subtitle')} hideMoreButton />
      <div className="mx-auto max-w-[1200px] px-4 lg:px-8">
        <ul className="overflow-hidden rounded-2xl border bg-card" data-testid="more-list">
          {moreSections.map((section) => {
            const Icon = section.icon
            return (
              <li key={section.id} className="border-b last:border-b-0">
                <Link
                  to={section.path}
                  viewTransition
                  className="pressable flex min-h-14 items-center gap-3.5 px-4 text-[1.0625rem] font-medium transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
                    <Icon className="size-[1.125rem]" strokeWidth={1.9} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{t(section.labelKey)}</span>
                  <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </>
  )
}
