import { apiFetch } from './http'
import type { PushPayload, PushSubscriptionDraft, VapidPublicKey } from './types'

export const pushKeys = {
  vapidKey: ['push', 'vapid-public-key'] as const,
}

/** GAP `GET /api/push/vapid-public-key`. */
export function getVapidPublicKey(signal?: AbortSignal): Promise<VapidPublicKey> {
  return apiFetch<VapidPublicKey>('/push/vapid-public-key', { signal })
}

/** GAP `POST /api/push/subscriptions` → 201. */
export function subscribePush(subscription: PushSubscriptionDraft): Promise<void> {
  return apiFetch<undefined>('/push/subscriptions', { method: 'POST', body: subscription })
}

/** GAP `DELETE /api/push/subscriptions` `{endpoint}` → 204. */
export function unsubscribePush(endpoint: string): Promise<void> {
  return apiFetch<undefined>('/push/subscriptions', { method: 'DELETE', body: { endpoint } })
}

/** GAP, dev only: `POST /api/push/test` `{type}` → the payload a real push would carry. */
export function sendTestPush(type: string): Promise<PushPayload> {
  return apiFetch<PushPayload>('/push/test', { method: 'POST', body: { type } })
}
