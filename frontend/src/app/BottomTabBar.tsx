import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { cn } from '@/lib/cn'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { activeMobileTabIndex, COMPACT_TABS_QUERY, mobileTabsFor } from './sections'

/**
 * Mobile/tablet navigation (< lg): 56px + safe area, sliding indicator on the active tab.
 * Panoramica, Agenda, Clienti, Pacchetti, Spese, Servizi. On narrow screens (< 400px) the first
 * four plus "Altro"; the other sections are always reachable from the header menu button.
 */
export function BottomTabBar() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const mobileTabs = mobileTabsFor(useMediaQuery(COMPACT_TABS_QUERY))
  const active = activeMobileTabIndex(mobileTabs, pathname)

  return (
    <nav
      data-testid="bottom-tab-bar"
      aria-label={t('nav.main')}
      className="pb-safe pl-safe pr-safe fixed inset-x-0 bottom-0 z-40 border-t bg-background/85 backdrop-blur-xl backdrop-saturate-150 lg:hidden"
    >
      <div
        className="relative mx-auto grid h-(--tabbar-height) max-w-xl"
        style={{ gridTemplateColumns: `repeat(${String(mobileTabs.length)}, minmax(0, 1fr))` }}
      >
        {active >= 0 && (
          <span
            aria-hidden="true"
            className="absolute top-0 left-0 flex h-0.5 justify-center transition-transform duration-[220ms] ease-out motion-reduce:transition-none"
            style={{
              width: `${100 / mobileTabs.length}%`,
              transform: `translateX(${active * 100}%)`,
            }}
          >
            <span className="h-full w-10 rounded-full bg-primary" />
          </span>
        )}
        {mobileTabs.map((tab, index) => {
          const Icon = tab.icon
          const isActive = index === active
          return (
            <Link
              key={tab.id}
              to={tab.path}
              viewTransition
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'pressable flex min-w-0 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                isActive ? 'text-link' : 'text-muted-foreground',
              )}
            >
              <Icon className="size-6" strokeWidth={isActive ? 2.1 : 1.75} aria-hidden="true" />
              <span className="max-w-full truncate px-0.5">{t(tab.labelKey)}</span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
