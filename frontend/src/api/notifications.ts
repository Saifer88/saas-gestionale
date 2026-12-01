import { apiFetch } from './http'
import type { NotificationPreferences } from './types'

export const notificationKeys = {
  preferences: ['notifications', 'preferences'] as const,
}

/** GAP `GET /api/notifications/preferences` (account level). */
export function getNotificationPreferences(signal?: AbortSignal): Promise<NotificationPreferences> {
  return apiFetch<NotificationPreferences>('/notifications/preferences', { signal })
}

/** GAP `PUT /api/notifications/preferences`. */
export function updateNotificationPreferences(
  preferences: NotificationPreferences,
): Promise<NotificationPreferences> {
  return apiFetch<NotificationPreferences>('/notifications/preferences', {
    method: 'PUT',
    body: preferences,
  })
}
