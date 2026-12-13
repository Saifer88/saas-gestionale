/**
 * In-app alerts registry. Adding an alert = one entry here + its i18n keys
 * (`settings:notifications.alerts.types.<key>`) + its boolean in `AgendaPreferences`.
 */
import { CalendarClock, type LucideIcon } from 'lucide-react'
import { createContext, useContext } from 'react'
import type { AgendaPreferences, Uuid } from '@/api/types'
import { useAgendaPreferences } from '@/features/agenda/useAgendaPreferences'
import type { DoubleBooking } from './domain/doubleBooking'

export type AlertKey = keyof Pick<AgendaPreferences, 'doubleBookingAlert'>

export interface AlertDefinition {
  key: AlertKey
  icon: LucideIcon
}

export const alertTypes: readonly AlertDefinition[] = [{ key: 'doubleBookingAlert', icon: CalendarClock }]

/** Whether an alert is on; off until the preferences are loaded (no flash when disabled). */
export function useAlertEnabled(key: AlertKey): boolean {
  return useAgendaPreferences().data?.[key] ?? false
}

const NONE: readonly DoubleBooking[] = []

/** Double bookings of the visible Agenda period, by session (provided by the Agenda page). */
export const SessionAlertsContext = createContext<ReadonlyMap<Uuid, DoubleBooking[]>>(new Map())

export function useSessionAlerts(sessionId: Uuid): readonly DoubleBooking[] {
  return useContext(SessionAlertsContext).get(sessionId) ?? NONE
}
