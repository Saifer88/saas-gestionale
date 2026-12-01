/** `NotificationResource`: notification preferences (account level). */
import { http, HttpResponse } from 'msw'
import type { NotificationPreferences } from '@/api/types'
import { getDb, mutateDb } from '../db'
import { API, jsonBody, latency, requireAuth, validationError } from './utils'

const MINUTES_BEFORE = [0, 5, 15, 30, 60]
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

export const notificationHandlers = [
  http.get(`${API}/notifications/preferences`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const stored = getDb().notificationPreferences
    // A state saved by an older mock version has no `includeAmount`.
    const summary: { includeAmount?: boolean } = stored.dailySummary
    return HttpResponse.json({
      ...stored,
      dailySummary: { ...stored.dailySummary, includeAmount: summary.includeAmount ?? true },
    })
  }),

  http.put(`${API}/notifications/preferences`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const body = await jsonBody<NotificationPreferences>(request)
    const invalid = validationError('update.preferences', {
      'lessonStart.minutesBefore':
        body.lessonStart && MINUTES_BEFORE.includes(body.lessonStart.minutesBefore)
          ? undefined
          : 'must be one of 0, 5, 15, 30, 60',
      'dailySummary.time':
        body.dailySummary && TIME.test(body.dailySummary.time) ? undefined : 'must match HH:mm',
    })
    if (invalid) return invalid
    const { lessonStart, dailySummary } = body as NotificationPreferences
    // Optional in the request like the backend DTO (`Boolean`, default true).
    const sent: { includeAmount?: boolean } = dailySummary
    const preferences: NotificationPreferences = {
      lessonStart: {
        enabled: lessonStart.enabled,
        minutesBefore: lessonStart.minutesBefore,
      },
      dailySummary: {
        enabled: dailySummary.enabled,
        time: dailySummary.time,
        includeAmount: sent.includeAmount ?? true,
      },
    }
    mutateDb((db) => {
      db.notificationPreferences = preferences
    })
    return HttpResponse.json(preferences)
  }),
]
