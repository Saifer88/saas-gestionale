import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { agendaKeys, listSessions } from '@/api/agenda'
import { addDays, toLocalDate } from '@/lib/dates'
import { useAlertEnabled } from './alerts'
import { doubleBookings } from './domain/doubleBooking'

/** Days looked ahead (today included). */
export const ALERT_DAYS = 14

/**
 * Upcoming alerts (today and the next two weeks), shared by the "Oggi" section and the
 * header/sidebar signal (same cached query). Empty while loading or when the alert is off.
 */
export function useUpcomingAlerts(now: Date) {
  const enabled = useAlertEnabled('doubleBookingAlert')
  const filter = { from: toLocalDate(now), to: toLocalDate(addDays(now, ALERT_DAYS - 1)) }
  const sessions = useQuery({
    queryKey: agendaKeys.sessionList(filter),
    queryFn: ({ signal }) => listSessions(filter, signal),
    enabled,
  })
  const bookings = useMemo(
    () =>
      enabled
        ? doubleBookings(
            (sessions.data ?? []).map((session) => ({
              id: session.id,
              start: session.startDate,
              status: session.status,
              serviceId: session.serviceId,
              courseId: session.courseId,
              clientIds: session.participants.map((p) => p.clientId),
            })),
          )
        : [],
    [enabled, sessions.data],
  )
  return { bookings, count: bookings.length }
}
