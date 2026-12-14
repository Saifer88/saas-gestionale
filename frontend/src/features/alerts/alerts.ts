/**
 * In-app alerts registry. Adding an alert = one entry here + its i18n keys
 * (`settings:notifications.alerts.types.<key>`) + its boolean in `AgendaPreferences`.
 */
import { CalendarClock, Layers, type LucideIcon } from 'lucide-react'
import { createContext, useContext } from 'react'
import type { AgendaPreferences, Uuid } from '@/api/types'
import { useAgendaPreferences } from '@/features/agenda/useAgendaPreferences'
import type { DoubleBooking } from './domain/doubleBooking'
import type { PackageAlert } from './domain/packageAlerts'

export type AlertKey = keyof Pick<AgendaPreferences, 'doubleBookingAlert' | 'packageAlert'>

export interface AlertDefinition {
  key: AlertKey
  icon: LucideIcon
}

export const alertTypes: readonly AlertDefinition[] = [
  { key: 'doubleBookingAlert', icon: CalendarClock },
  { key: 'packageAlert', icon: Layers },
]

/** Whether an alert is on; off until the preferences are loaded (no flash when disabled). */
export function useAlertEnabled(key: AlertKey): boolean {
  return useAgendaPreferences().data?.[key] ?? false
}

/** The alerts of one session. */
export interface SessionAlerts {
  doubleBookings: readonly DoubleBooking[]
  packages: readonly PackageAlert[]
}

export interface SessionAlertsIndex {
  doubleBookings: ReadonlyMap<Uuid, DoubleBooking[]>
  packages: ReadonlyMap<Uuid, PackageAlert[]>
}

const NONE: SessionAlerts = { doubleBookings: [], packages: [] }

/** Alerts by session, provided by the Agenda page. */
export const SessionAlertsContext = createContext<SessionAlertsIndex>({
  doubleBookings: new Map(),
  packages: new Map(),
})

export function useSessionAlerts(sessionId: Uuid): SessionAlerts {
  const index = useContext(SessionAlertsContext)
  const doubleBookings = index.doubleBookings.get(sessionId)
  const packages = index.packages.get(sessionId)
  return doubleBookings || packages
    ? { doubleBookings: doubleBookings ?? [], packages: packages ?? [] }
    : NONE
}

/** The alerts of one person of the session. */
export function alertsOfClient(alerts: SessionAlerts, clientId: Uuid): SessionAlerts {
  return {
    doubleBookings: alerts.doubleBookings.filter((item) => item.clientId === clientId),
    packages: alerts.packages.filter((item) => item.clientId === clientId),
  }
}

export const alertCount = (alerts: SessionAlerts) =>
  alerts.doubleBookings.length + alerts.packages.length

/** "Prenotazione doppia …, Pacchetto insufficiente" (accessible names, grid block labels). */
export function alertSummary(
  alerts: SessionAlerts,
  t: (key: 'alerts.doubleBooking.short' | 'alerts.package.short') => string,
): string {
  return [
    alerts.doubleBookings.length ? t('alerts.doubleBooking.short') : '',
    alerts.packages.length ? t('alerts.package.short') : '',
  ]
    .filter(Boolean)
    .join(', ')
}
