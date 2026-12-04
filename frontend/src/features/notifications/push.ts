/**
 * Device-side Web Push: subscription with the backend VAPID key, unsubscription and the
 * mock-only test notification. The API calls live in `src/api/push.ts`.
 */
import { getVapidPublicKey, sendTestPush, subscribePush, unsubscribePush } from '@/api/push'
import { apiMocksEnabled } from '@/auth/demo'

/** Web Push is possible in this context (service worker + Push API + Notification API). */
export function isPushSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    'PushManager' in window &&
    'Notification' in window
  )
}

/** base64url (VAPID public key) → bytes for `applicationServerKey`. */
export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4)
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

export class NoServiceWorkerError extends Error {
  constructor() {
    super('No active service worker')
    this.name = 'NoServiceWorkerError'
  }
}

/** The PWA registration, waiting up to `timeoutMs` for it to become ready (null if none). */
export async function getPushRegistration(
  timeoutMs = 4000,
): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  const registration = await navigator.serviceWorker.getRegistration()
  if (registration?.active) return registration
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      resolve(null)
    }, timeoutMs)
  })
  try {
    return await Promise.race([navigator.serviceWorker.ready, timeout])
  } finally {
    clearTimeout(timer)
  }
}

async function requireRegistration(): Promise<ServiceWorkerRegistration> {
  const registration = await getPushRegistration()
  if (!registration) throw new NoServiceWorkerError()
  return registration
}

/** The current push subscription of this device, if any. */
export async function getDeviceSubscription(): Promise<PushSubscription | null> {
  const registration = await getPushRegistration()
  return registration ? registration.pushManager.getSubscription() : null
}

/** Subscribes this device (reusing an existing subscription) and registers it on the backend. */
export async function subscribeDevice(): Promise<PushSubscription> {
  const registration = await requireRegistration()
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array((await getVapidPublicKey()).publicKey),
    }))
  const json = subscription.toJSON()
  await subscribePush({
    endpoint: subscription.endpoint,
    keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
    userAgent: navigator.userAgent,
  })
  return subscription
}

/** Unsubscribes this device locally, then removes it from the backend. */
export async function unsubscribeDevice(): Promise<void> {
  const subscription = await getDeviceSubscription()
  if (!subscription) return
  const { endpoint } = subscription
  await subscription.unsubscribe()
  await unsubscribePush(endpoint)
}

/** Rejects after `ms`, so a best-effort push call can never block login/logout. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('timeout'))
    }, ms)
  })
  return Promise.race([promise, timeout]).finally(() => {
    clearTimeout(timer)
  })
}

/**
 * Logout: detaches this device from the account that is leaving, so its notifications stop
 * arriving here. The backend DELETE runs first, while the session token is still valid;
 * the local subscription is removed in any case. Best effort, never throws.
 */
export async function detachDeviceOnLogout(timeoutMs = 3000): Promise<void> {
  if (!isPushSupported()) return
  try {
    const subscription = await withTimeout(getDeviceSubscription(), timeoutMs)
    if (!subscription) return
    try {
      await withTimeout(unsubscribePush(subscription.endpoint), timeoutMs)
    } finally {
      await subscription.unsubscribe()
    }
  } catch {
    // Offline or gap endpoint missing: the local unsubscribe above is what matters.
  }
}

/**
 * Login: if this device already holds a subscription with granted permission (e.g. the
 * previous session expired without a logout), re-registers it for the account that just
 * signed in, so the backend binds the endpoint to the right account. Best effort.
 */
export async function rebindDeviceAfterLogin(timeoutMs = 3000): Promise<void> {
  if (!isPushSupported() || Notification.permission !== 'granted') return
  try {
    const subscription = await withTimeout(getDeviceSubscription(), timeoutMs)
    if (subscription) await withTimeout(subscribeDevice(), timeoutMs)
  } catch {
    // Retried implicitly the next time the user toggles notifications.
  }
}

/**
 * Asks `POST /api/push/test` for a push of `type`. The real backend delivers it through the
 * push service to this device's subscription; the mock cannot, so there the payload it returns
 * is shown locally the way the service worker would.
 */
export async function showTestNotification(type: string): Promise<void> {
  const registration = await requireRegistration()
  const payload = await sendTestPush(type)
  if (!apiMocksEnabled) return
  await registration.showNotification(payload.title, {
    body: payload.body,
    tag: payload.tag,
    icon: '/pwa-192x192.png',
    badge: '/notification-badge-96x96.png',
    data: { url: payload.url, type: payload.type },
  })
}
