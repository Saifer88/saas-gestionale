import { useTranslation } from 'react-i18next'
import { Navigate, Outlet, ScrollRestoration, useSearchParams } from 'react-router'
import { BottomTabBar } from './BottomTabBar'
import { OfflineBanner } from './OfflineBanner'
import { Sidebar } from './Sidebar'
import { ScreenMain } from './ScreenMain'
import { useNow } from '@/features/agenda/useNow'
import { useUpcomingAlerts } from '@/features/alerts/useUpcomingAlerts'
import { TODAY_PATH } from '@/features/overview/TodayButton'
import { useTodayIssues } from '@/features/overview/useTodayIssues'

/** Authenticated layout: desktop sidebar, mobile tabs and header menu. */
export function AppShell() {
  const { t } = useTranslation()
  const now = useNow()
  const { count } = useTodayIssues(now)
  const alerts = useUpcomingAlerts(now).count
  // Old links to the former "Oggi" sheet (`?oggi=1` on any page) open its page.
  const [params] = useSearchParams()
  if (params.has('oggi')) return <Navigate to={TODAY_PATH} replace />
  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t('actions.skipToContent')}
      </a>
      <Sidebar issueCount={count} alertCount={alerts} />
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
