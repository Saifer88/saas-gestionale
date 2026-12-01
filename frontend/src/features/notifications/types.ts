/**
 * Notification types registry. Adding a type = one entry here + its i18n keys
 * (`settings:notifications.types.<key>`) + the field in `NotificationPreferences`.
 */
import { BellRing, CalendarDays, type LucideIcon } from 'lucide-react'
import type { NotificationPreferences } from '@/api/types'

export type NotificationTypeKey = keyof NotificationPreferences

/** Allowed lead times for `lessonStart` (minutes before the session). */
export const LEAD_TIMES = [0, 5, 15, 30, 60] as const
export type LeadTime = (typeof LEAD_TIMES)[number]

export type NotificationOption =
  /** A choice among fixed minute values (`<select>`). */
  | { kind: 'leadTime'; field: 'minutesBefore'; values: readonly LeadTime[] }
  /** A time of day `HH:mm`. */
  | { kind: 'time'; field: 'time' }

export interface NotificationTypeDefinition {
  key: NotificationTypeKey
  icon: LucideIcon
  option: NotificationOption
  /** A second on/off choice shown under the option (e.g. the amount in the daily summary). */
  toggle?: { field: 'includeAmount' }
}

export const notificationTypes: readonly NotificationTypeDefinition[] = [
  {
    key: 'lessonStart',
    icon: BellRing,
    option: { kind: 'leadTime', field: 'minutesBefore', values: LEAD_TIMES },
  },
  {
    key: 'dailySummary',
    icon: CalendarDays,
    option: { kind: 'time', field: 'time' },
    toggle: { field: 'includeAmount' },
  },
]

/** Defaults (also what a new account gets on the backend). */
export const defaultNotificationPreferences: NotificationPreferences = {
  lessonStart: { enabled: true, minutesBefore: 15 },
  dailySummary: { enabled: true, time: '07:30', includeAmount: true },
}

export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
