/** Test doubles for the Push/Notification/Service Worker APIs that jsdom lacks. */
import { vi } from 'vitest'

export interface PushStubOptions {
  serviceWorker?: boolean
  pushManager?: boolean
  permission?: NotificationPermission
  /** Answer of `Notification.requestPermission()`. */
  requestResult?: NotificationPermission
  subscribed?: boolean
  standalone?: boolean
  subscribeError?: Error
}

export const FAKE_ENDPOINT = 'https://push.example.test/send/device-1'

export function stubPush(options: PushStubOptions = {}) {
  const {
    serviceWorker = true,
    pushManager = true,
    permission = 'default',
    requestResult = 'granted',
    subscribed = false,
    standalone = false,
    subscribeError,
  } = options

  let current: PushSubscription | null = null
  const unsubscribe = vi.fn(() => {
    current = null
    return Promise.resolve(true)
  })
  const fakeSubscription = {
    endpoint: FAKE_ENDPOINT,
    toJSON: () => ({ endpoint: FAKE_ENDPOINT, keys: { p256dh: 'p256dh-key', auth: 'auth-key' } }),
    unsubscribe,
  } as unknown as PushSubscription
  if (subscribed) current = fakeSubscription

  const subscribe = vi.fn((_options: PushSubscriptionOptionsInit) => {
    if (subscribeError) return Promise.reject(subscribeError)
    current = fakeSubscription
    return Promise.resolve(fakeSubscription)
  })
  const registration = {
    active: {},
    pushManager: {
      getSubscription: vi.fn(() => Promise.resolve(current)),
      subscribe,
    },
    showNotification: vi.fn(() => Promise.resolve()),
  } as unknown as ServiceWorkerRegistration

  const notification = {
    permission,
    requestPermission: vi.fn(() => {
      notification.permission = requestResult
      return Promise.resolve(requestResult)
    }),
  }

  if (serviceWorker) {
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: () => Promise.resolve(registration),
        ready: Promise.resolve(registration),
      },
    })
  }
  if (pushManager) {
    vi.stubGlobal('PushManager', function PushManager() {
      // marker only
    })
    vi.stubGlobal('Notification', notification)
  }
  if (standalone) {
    globalThis.__mediaMatches = (query) => query.includes('display-mode: standalone')
  }
  return { registration, subscribe, unsubscribe, notification, fakeSubscription }
}

export function unstubPush() {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'serviceWorker')
}
