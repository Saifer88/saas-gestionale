import { useTranslation } from 'react-i18next'
import { Outlet, ScrollRestoration } from 'react-router'
import { BottomTabBar } from './BottomTabBar'
import { OfflineBanner } from './OfflineBanner'
import { Sidebar } from './Sidebar'
import { ScreenMain } from './ScreenMain'

/** Authenticated layout: desktop sidebar, mobile tabs and header menu. */
export function AppShell() {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t('actions.skipToContent')}
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineBanner />
        <ScreenMain
          id="main"
          tabIndex={-1}
          className="pl-safe pr-safe flex-1 pb-[calc(var(--tabbar-height)+env(safe-area-inset-bottom)+1.5rem)] outline-none lg:pb-10"
        >
          <Outlet />
        </ScreenMain>
      </div>
      <BottomTabBar />
      <ScrollRestoration />
    </div>
  )
}
