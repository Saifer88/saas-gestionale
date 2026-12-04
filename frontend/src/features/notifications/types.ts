/**
 * Notification types registry. Adding a type = one entry here + its i18n keys
 * (`settings:notifications.types.<key>`) + the field in `NotificationPreferences`.
 */
import { BellRing, CalendarDays, type LucideIcon } from 'lucide-react'
import type { NotificationPreferences } from '@/api/types'

export type NotificationTypeKey = keyof NotificationPreferences

/** Minutes before the lesson (first lesson of the day for the summary). */
export const LEAD_TIMES = [0, 5, 15, 30, 60] as const

export interface NotificationTypeDefinition {
  key: NotificationTypeKey
  icon: LucideIcon
}

export const notificationTypes: readonly NotificationTypeDefinition[] = [
  {
    key: 'lessonStart',
    icon: BellRing,
  },
  {
    key: 'dailySummary',
    icon: CalendarDays,
  },
]

/** Defaults (also what a new account gets on the backend). */
export const defaultNotificationPreferences: NotificationPreferences = {
  lessonStart: { enabled: true, minutesBefore: 15 },
  dailySummary: { enabled: true, minutesBefore: 30, time: '07:30', includeAmount: true },
}
