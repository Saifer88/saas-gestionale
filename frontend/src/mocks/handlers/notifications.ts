/** `NotificationResource`: notification preferences (account level). */
import { http, HttpResponse } from 'msw'
import type { NotificationPreferences } from '@/api/types'
import { getDb, mutateDb } from '../db'
import { API, jsonBody, latency, requireAuth, validationError } from './utils'

const MINUTES_BEFORE = [0, 5, 15, 30, 60]
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
type Summary = NotificationPreferences['dailySummary']
type LegacySummary = Pick<Summary, 'enabled'> & Partial<Summary>
type PreferencesInput = Pick<NotificationPreferences, 'lessonStart'> & {
  dailySummary: LegacySummary
}

function storedPreferences(): NotificationPreferences {
  const stored = getDb().notificationPreferences
  const summary: LegacySummary = stored.dailySummary
  return {
    ...stored,
    dailySummary: {
      ...summary,
      minutesBefore: summary.minutesBefore ?? 30,
      time: summary.time ?? '07:30',
      includeAmount: summary.includeAmount ?? true,
    },
  }
}

export const notificationHandlers = [
  http.get(`${API}/notifications/preferences`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    return HttpResponse.json(storedPreferences())
  }),

  http.put(`${API}/notifications/preferences`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const body = await jsonBody<PreferencesInput>(request)
    const invalid = validationError('update.preferences', {
      'lessonStart.minutesBefore':
        body.lessonStart && MINUTES_BEFORE.includes(body.lessonStart.minutesBefore)
          ? undefined
          : 'must be one of 0, 5, 15, 30, 60',
      'dailySummary.minutesBefore':
        body.dailySummary &&
        (body.dailySummary.minutesBefore == null
          ? body.dailySummary.time != null
          : MINUTES_BEFORE.includes(body.dailySummary.minutesBefore))
          ? undefined
          : 'must be one of 0, 5, 15, 30, 60',
      'dailySummary.time':
        body.dailySummary?.time == null || TIME.test(body.dailySummary.time)
          ? undefined
          : 'must match HH:mm',
    })
    if (invalid) return invalid
    const { lessonStart, dailySummary } = body as PreferencesInput
    const stored = storedPreferences().dailySummary
    const preferences: NotificationPreferences = {
      lessonStart: {
        enabled: lessonStart.enabled,
        minutesBefore: lessonStart.minutesBefore,
      },
      dailySummary: {
        enabled: dailySummary.enabled,
        minutesBefore: dailySummary.minutesBefore ?? stored.minutesBefore,
        time: dailySummary.time ?? stored.time,
        includeAmount: dailySummary.includeAmount ?? true,
      },
    }
    mutateDb((db) => {
      db.notificationPreferences = preferences
    })
    return HttpResponse.json(preferences)
  }),
]
