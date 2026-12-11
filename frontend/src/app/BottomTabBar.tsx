import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { cn } from '@/lib/cn'
import { activeMobileTabIndex, mobileTabs } from './sections'
import { TodayBadge } from './TodayBadge'

/** Keep the same destinations across all widths below the desktop breakpoint. */
export function BottomTabBar({ issueCount }: { issueCount?: number }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const active = activeMobileTabIndex(pathname)

  return (
    <nav
      data-testid="bottom-tab-bar"
      aria-label={t('nav.main')}
      className="pb-safe pl-safe pr-safe fixed inset-x-0 bottom-0 z-40 border-t bg-background/85 backdrop-blur-xl backdrop-saturate-150 lg:hidden"
    >
      <div className="relative mx-auto grid h-(--tabbar-height) max-w-xl grid-cols-5">
        {active >= 0 && mobileTabs[active]?.id !== 'agenda' && (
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
          const isAgenda = tab.id === 'agenda'
          return (
            <Link
              key={tab.id}
              to={tab.path}
              aria-current={isActive ? 'page' : undefined}
              aria-description={
                tab.id === 'today' && issueCount
                  ? t('nav.todayAttention', { count: issueCount })
                  : undefined
              }
              className={cn(
                'pressable flex min-w-0 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                isActive ? 'text-link' : 'text-muted-foreground',
              )}
            >
              {isAgenda ? (
                // Raised centre action: a filled circle cut out of the bar by a background ring.
                <span
                  data-testid="agenda-tab-button"
                  className={cn(
                    '-mt-6 mb-0.5 grid size-14 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-float ring-4 ring-background transition-[box-shadow,transform] duration-200',
                    isActive &&
                      'shadow-[0_0_0_6px_color-mix(in_srgb,var(--primary)_22%,transparent)]',
                  )}
                >
                  <Icon className="size-7" strokeWidth={2} aria-hidden="true" />
                </span>
              ) : (
                <span className="relative">
                  <Icon className="size-6" strokeWidth={isActive ? 2.1 : 1.75} aria-hidden="true" />
                  {tab.id === 'today' && !!issueCount && (
                    <TodayBadge count={issueCount} className="absolute -top-1 left-4" />
                  )}
                </span>
              )}
              <span className={cn('max-w-full truncate px-0.5', isAgenda && 'font-semibold')}>
                {t(tab.labelKey)}
              </span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
