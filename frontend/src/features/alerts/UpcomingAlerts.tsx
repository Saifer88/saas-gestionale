import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { AgendaLookups } from '@/features/agenda/useAgenda'
import { cn } from '@/lib/cn'
import { formatTime, formatWeekdayDay } from '@/lib/dates'
import {
  AlertMarker,
  DoubleBookingDetails,
  PackageAlertDetails,
  WarningTriangle,
} from './AlertMarker'
import { useUpcomingAlerts } from './useUpcomingAlerts'

/**
 * "Avvisi" of the "Oggi" sheet: the upcoming double bookings (today and the next two weeks)
 * and the bookings their package does not cover (one row per package).
 * Nothing at all when the alert is off or there is nothing to report.
 */
export function UpcomingAlerts({
  now,
  lookups,
  className,
}: {
  now: Date
  lookups: Pick<AgendaLookups, 'clientName' | 'courseName' | 'agendaServiceName'>
  className?: string
}) {
  const { t } = useTranslation('overview')
  const { bookings, packageGroups, count } = useUpcomingAlerts(now)

  if (count === 0) return null
  return (
    <section
      aria-labelledby="today-alerts"
      data-testid="today-alerts"
      className={cn('rounded-2xl border bg-card p-4 sm:p-6', className)}
    >
      <h2 id="today-alerts" className="flex items-center gap-2 font-semibold">
        <WarningTriangle className="size-[1.125rem]" />
        {t('today.alerts.title')}
        <span
          aria-hidden="true"
          className="inline-flex min-w-6 items-center justify-center rounded-full bg-yellow-400/25 px-2 py-0.5 text-sm tabular-nums text-foreground"
        >
          {count}
        </span>
      </h2>
      <ul className="mt-1 divide-y">
        {bookings.map((booking) => (
          <li key={`${booking.day}-${booking.clientId}`} className="flex items-center gap-2 py-2">
            <AlertMarker
              label={t('today.alerts.details', { name: lookups.clientName(booking.clientId) })}
            >
              <DoubleBookingDetails bookings={[booking]} lookups={lookups} />
            </AlertMarker>
            <Link
              to={`/agenda?vista=giorno&data=${booking.day}`}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-base leading-snug font-semibold text-foreground">
                  {lookups.clientName(booking.clientId)}
                </span>
                <span className="block text-xs leading-snug text-muted-foreground">
                  {t('today.alerts.doubleBooking', {
                    count: booking.sessions.length,
                    day: formatWeekdayDay(booking.day),
                    times: booking.sessions.map((s) => formatTime(s.start)).join(', '),
                  })}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        ))}
        {packageGroups.map(({ pkg, clientId, alerts }) => {
          const first = alerts[0]?.session
          return (
            <li key={pkg.id} data-testid="package-alert" className="flex items-center gap-2 py-2">
              <AlertMarker label={t('today.alerts.details', { name: lookups.clientName(clientId) })}>
                <PackageAlertDetails alerts={alerts.slice(0, 1)} lookups={lookups} />
              </AlertMarker>
              <Link
                to={
                  first
                    ? `/agenda?vista=giorno&data=${first.startDate.slice(0, 10)}&sessione=${encodeURIComponent(first.id)}`
                    : '/agenda'
                }
                className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-base leading-snug font-semibold text-foreground">
                    {lookups.clientName(clientId)}
                  </span>
                  <span className="block text-xs leading-snug text-muted-foreground">
                    {t('today.alerts.package', {
                      count: alerts.length,
                      service: lookups.agendaServiceName(pkg.serviceId),
                      when: alerts
                        .map(({ session }) =>
                          `${formatWeekdayDay(session.startDate)} ${formatTime(session.startDate)}`,
                        )
                        .join(', '),
                    })}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
