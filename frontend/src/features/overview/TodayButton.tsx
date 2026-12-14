import { Bell } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router'
import { DEFAULT_PATH } from '@/app/sections'
import { TodayBadge } from '@/app/TodayBadge'
import { Button } from '@/components/ui/button'
import { useNow } from '@/features/agenda/useNow'
import { AlertSignal } from '@/features/alerts/AlertMarker'
import { useUpcomingAlerts } from '@/features/alerts/useUpcomingAlerts'
import { cn } from '@/lib/cn'
import { useTodayIssues } from './useTodayIssues'

export const TODAY_PATH = '/panoramica/oggi'

/**
 * Header icon (phones): opens the "Oggi" page; tapped again there, it goes back where it came
 * from (Panoramica after a direct link), like closing a panel. One numeric badge, top right: red with the
 * lessons to fix (today + yesterday), or, when there are none, yellow with the alerts. Alerts
 * next to lessons to fix show as a small yellow dot, so the two counts never stack on the icon.
 */
export function TodayButton() {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const open = location.pathname === TODAY_PATH
  const fromBell = (location.state as { fromBell?: boolean } | null)?.fromBell === true
  const now = useNow()
  const { count } = useTodayIssues(now)
  const alerts = useUpcomingAlerts(now).count
  const description = [
    count ? t('nav.todayAttention', { count }) : '',
    alerts ? t('nav.todayAlerts', { count: alerts }) : '',
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <Button
      asChild
      variant="ghost"
      size="icon"
      className={cn(
        'relative size-11 rounded-full lg:hidden',
        open ? 'bg-accent text-link' : 'text-muted-foreground',
      )}
    >
      <Link
        to={TODAY_PATH}
        state={{ fromBell: true }}
        data-testid="today-button"
        aria-label={t('nav.today')}
        aria-description={description || undefined}
        aria-current={open ? 'page' : undefined}
        onClick={(event) => {
          if (!open) return
          event.preventDefault()
          if (fromBell) void navigate(-1)
          else void navigate(DEFAULT_PATH, { replace: true })
        }}
      >
        <Bell className="size-6" strokeWidth={1.9} aria-hidden="true" />
        {count ? (
          <>
            <TodayBadge count={count} className="absolute top-1 right-0.5" />
            {!!alerts && (
              <span
                aria-hidden="true"
                data-testid="alert-signal"
                className="absolute right-2 bottom-2 size-2.5 rounded-full bg-yellow-400 ring-2 ring-background"
              />
            )}
          </>
        ) : (
          !!alerts && <AlertSignal count={alerts} className="absolute top-1 -right-0.5" />
        )}
      </Link>
    </Button>
  )
}
