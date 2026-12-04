/// <reference lib="webworker" />
/**
 * PWA service worker (vite-plugin-pwa `injectManifest`). The only service worker of the app:
 * mocks run in-page, so nothing here knows about them.
 * - precache the app shell (JS, CSS, HTML, fonts, icons) and serve `index.html` for navigations;
 * - the API is online-only: `/api` and `/q` are never cached nor routed;
 * - Web Push: payload contract `{type,title,body,url,tag}`; lesson titles include client surnames.
 */
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare let self: ServiceWorkerGlobalScope

interface PushPayload {
  type?: string
  title?: string
  body?: string
  url?: string
  tag?: string
}

// Fallback texts when a push arrives without (or with an unreadable) payload.
const FALLBACK = {
  title: 'Gestionale Paola',
  body: 'Hai una nuova notifica.',
  url: '/panoramica',
}

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/^\/api\//, /^\/q\//],
  }),
)

self.addEventListener('message', (event) => {
  const data = event.data as { type?: string } | null
  if (data?.type === 'SKIP_WAITING') void self.skipWaiting()
})

function readPayload(event: PushEvent): PushPayload {
  if (!event.data) return {}
  try {
    const parsed: unknown = event.data.json()
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return { body: event.data.text() }
  }
}

/** Only same-origin relative paths are followed (a push must not open arbitrary sites). */
function safeUrl(url: string | undefined): string {
  return url?.startsWith('/') && !url.startsWith('//') ? url : FALLBACK.url
}

self.addEventListener('push', (event) => {
  const payload = readPayload(event)
  const options: NotificationOptions = {
    body: payload.body ?? FALLBACK.body,
    icon: '/pwa-192x192.png',
    badge: '/notification-badge-96x96.png',
    data: { url: safeUrl(payload.url), type: payload.type ?? 'generic' },
  }
  if (payload.tag) options.tag = payload.tag
  event.waitUntil(self.registration.showNotification(payload.title ?? FALLBACK.title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = event.notification.data as { url?: string } | null
  const target = new URL(safeUrl(data?.url), self.location.origin).href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const existing = windows.find((client) => new URL(client.url).origin === self.location.origin)
      if (existing) {
        const focused = await existing.focus()
        await focused.navigate(target).catch(() => undefined)
        return
      }
      await self.clients.openWindow(target)
    })(),
  )
})
