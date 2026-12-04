/** `PushResource`: Web Push subscriptions and the test push (always enabled in the mock). */
import { http, HttpResponse } from 'msw'
import type { PushPayload, PushSubscriptionDraft } from '@/api/types'
import { formatLocalDateTime, toLocalDate } from '@/lib/dates'
import { getDb, mutateDb } from '../db'
import { sessionEnd } from '../derive'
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
 * Test payloads mirror the backend: lesson titles include surnames and summaries
 * always include expected earnings, independently of the app's privacy mode.
 */
function testPayload(type: string, now = new Date()): PushPayload {
  const db = getDb()
  const today = toLocalDate(now)
  const dayUrl = `/agenda?vista=giorno&data=${today}`
  const sessions = sessionsOfDay(db, now)
  if (type === 'dailySummary') {
    const counted = sessions.filter((s) =>
      ['PLANNED', 'PROVISIONAL', 'COMPLETED'].includes(s.status),
    )
    const count = counted.length
    const earning = new Set(
      counted.filter((s) => ['PLANNED', 'COMPLETED'].includes(s.status)).map((s) => s.id),
    )
    const cents = db.participants
      .filter((p) => earning.has(p.sessionId) && p.packageId === null)
      .reduce((sum, p) => sum + p.priceCents, 0)
    const amount = new Intl.NumberFormat('it-IT', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100)
    const first = counted[0]
    const lastEnd = counted.map(sessionEnd).sort().at(-1)
    return {
      type: 'dailySummary',
      title: `Oggi € ${amount} per ${String(count)} ${count === 1 ? 'appuntamento' : 'appuntamenti'}`,
      body:
        first && lastEnd
          ? `inizi alle ${first.startDate.slice(11, 16)}, finisci alle ${lastEnd.slice(11, 16)}`
          : 'Oggi non hai appuntamenti in agenda.',
      url: dayUrl,
      tag: 'daily-summary',
    }
  }
  const nowKey = formatLocalDateTime(now)
  const next = sessions.find((s) => s.status === 'PLANNED' && s.startDate >= nowKey)
  const clientIds = new Set(
    db.participants.filter((p) => p.sessionId === next?.id).map((p) => p.clientId),
  )
  const surnames = [
    ...new Set(
      db.clients
        .filter((c) => clientIds.has(c.id))
        .map((c) => c.lastName.trim())
        .filter(Boolean),
    ),
  ]
    .sort()
    .join(', ')
  const minutes = db.notificationPreferences.lessonStart.minutesBefore
  return {
    type: 'lessonStart',
    title: `Sessione${surnames ? ` ${surnames}` : ''} in arrivo`,
    body: minutes === 0 ? 'Inizia ora.' : `Inizia tra ${String(minutes)} minuti.`,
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
