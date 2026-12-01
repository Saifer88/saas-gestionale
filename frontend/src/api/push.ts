import { apiFetch } from './http'
import type { PushPayload, PushSubscriptionDraft, VapidPublicKey } from './types'

export const pushKeys = {
  vapidKey: ['push', 'vapid-public-key'] as const,
}

/** `GET /api/push/vapid-public-key` → `{publicKey, testEnabled}` (503 when push is not configured). */
export function getVapidPublicKey(signal?: AbortSignal): Promise<VapidPublicKey> {
  return apiFetch<VapidPublicKey>('/push/vapid-public-key', { signal })
}

/** `POST /api/push/subscriptions` → 201 (upsert by endpoint; rebinds it to the caller). */
export function subscribePush(subscription: PushSubscriptionDraft): Promise<void> {
  return apiFetch<undefined>('/push/subscriptions', { method: 'POST', body: subscription })
}

/** `DELETE /api/push/subscriptions` `{endpoint}` → 204 (only the caller's own row). */
export function unsubscribePush(endpoint: string): Promise<void> {
  return apiFetch<undefined>('/push/subscriptions', { method: 'DELETE', body: { endpoint } })
}

/** `POST /api/push/test` `{type}` → the payload a real push carries (404 unless `testEnabled`). */
export function sendTestPush(type: string): Promise<PushPayload> {
  return apiFetch<PushPayload>('/push/test', { method: 'POST', body: { type } })
}
