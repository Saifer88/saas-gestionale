import { apiFetch } from './http'
import type { NotificationPreferences } from './types'

export const notificationKeys = {
  preferences: ['notifications', 'preferences'] as const,
}

/** `GET /api/notifications/preferences` (account level; defaults when never saved). */
export function getNotificationPreferences(signal?: AbortSignal): Promise<NotificationPreferences> {
  return apiFetch<NotificationPreferences>('/notifications/preferences', { signal })
}

/** `PUT /api/notifications/preferences` (the full object). */
export function updateNotificationPreferences(
  preferences: NotificationPreferences,
): Promise<NotificationPreferences> {
  return apiFetch<NotificationPreferences>('/notifications/preferences', {
    method: 'PUT',
    body: preferences,
  })
}
