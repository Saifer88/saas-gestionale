/** `PushResource`: Web Push subscriptions and the test push (always enabled in the mock). */
import { http, HttpResponse } from 'msw'
import type { PushPayload, PushSubscriptionDraft } from '@/api/types'
import { formatLocalDateTime, toLocalDate } from '@/lib/dates'
import { getDb, mutateDb } from '../db'
import { sessionsOfDay } from './agenda'
import {
  API,
  isBlank,
  jsonBody,
  latency,
  NOT_BLANK,
  noContent,
  nowLocal,
  requireAuth,
  validationError,
} from './utils'

/**
 * Mock VAPID public key (P-256, uncompressed, base64url). Generated once with Node
 * `crypto.createECDH('prime256v1')`; the private key was discarded, so pushes can never be
 * delivered with it. The real key pair belongs to backend configuration.
 */
export const MOCK_VAPID_PUBLIC_KEY =
  'BABAn9DEMiWIPwSW8yhFqsqxL3oSPuyvOW8ohggqGSJzpC-jffvj7nLN57BYGZMUH6onuJr6dZpxpWyvFpatUac'

/**
 * Payloads by notification type: generic texts, never names or personal data. The `url`
 * deep-links into the Agenda (`/agenda?vista=giorno&data=<today>[&sessione=<id>]`): session
 * ids are opaque, so the payload still carries nothing personal.
 */
function testPayload(type: string, now = new Date()): PushPayload {
  const db = getDb()
  const today = toLocalDate(now)
  const dayUrl = `/agenda?vista=giorno&data=${today}`
  const sessions = sessionsOfDay(db, now)
  if (type === 'dailySummary') {
    const count = sessions.length
    return {
      type: 'dailySummary',
      title: 'Riepilogo della giornata',
      body:
        count === 0
          ? 'Oggi non hai appuntamenti in agenda.'
          : count === 1
            ? 'Oggi hai 1 appuntamento in agenda.'
            : `Oggi hai ${String(count)} appuntamenti in agenda.`,
      url: dayUrl,
      tag: 'daily-summary',
    }
  }
  const nowKey = formatLocalDateTime(now)
  const next = sessions.find((s) => s.status === 'PLANNED' && s.startDate >= nowKey)
  const minutes = db.notificationPreferences.lessonStart.minutesBefore
  return {
    type: 'lessonStart',
    title: 'Lezione in arrivo',
    body:
      minutes === 0
        ? 'La prossima lezione sta per iniziare.'
        : `La prossima lezione inizia tra ${String(minutes)} minuti.`,
    url: next ? `${dayUrl}&sessione=${next.id}` : dayUrl,
    tag: 'lesson-start',
  }
}

export const pushHandlers = [
  http.get(`${API}/push/vapid-public-key`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    return HttpResponse.json({ publicKey: MOCK_VAPID_PUBLIC_KEY, testEnabled: true })
  }),

  http.post(`${API}/push/subscriptions`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const body = await jsonBody<PushSubscriptionDraft>(request)
    const invalid = validationError('subscribe.subscription', {
      endpoint: isBlank(body.endpoint) ? NOT_BLANK : undefined,
      'keys.p256dh': isBlank(body.keys?.p256dh) ? NOT_BLANK : undefined,
      'keys.auth': isBlank(body.keys?.auth) ? NOT_BLANK : undefined,
    })
    if (invalid) return invalid
    const { endpoint, keys } = body as PushSubscriptionDraft
    const subscription = {
      endpoint,
      keys: { p256dh: keys.p256dh, auth: keys.auth },
      userAgent: body.userAgent ?? '',
      createdAt: nowLocal(),
    }
    mutateDb((db) => {
      db.pushSubscriptions = db.pushSubscriptions
        .filter((s) => s.endpoint !== subscription.endpoint)
        .concat(subscription)
    })
    return new HttpResponse(null, { status: 201 })
  }),

  http.delete(`${API}/push/subscriptions`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const body = await jsonBody<{ endpoint: string }>(request)
    mutateDb((db) => {
      db.pushSubscriptions = db.pushSubscriptions.filter((s) => s.endpoint !== body.endpoint)
    })
    return noContent()
  }),

  http.post(`${API}/push/test`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const body = await jsonBody<{ type: string }>(request)
    return HttpResponse.json(testPayload(body.type ?? 'lessonStart'))
  }),
]
