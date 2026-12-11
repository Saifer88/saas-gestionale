/// <reference lib="webworker" />
/**
 * PWA service worker (vite-plugin-pwa `injectManifest`). The only service worker of the app:
 * mocks run in-page, so nothing here knows about them.
 * - precache the app shell (JS, CSS, HTML, fonts, icons) and serve `index.html` for navigations;
 * - the API is online-only: `/api` and `/q` are never cached nor routed;
 * - Web Push: payload contract `{type,title,body,url,tag}`; lesson titles include client surnames;
 * - Web Share Target: a contact shared from WhatsApp/Contacts (`POST /condividi`, vCard or text)
 *   is read here and handed to the page as `GET /condividi?nome=…&telefono=…`.
 */
import { cacheNames } from 'workbox-core'
import {
  addPlugins,
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  getCacheKeyForURL,
  precacheAndRoute,
} from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import {
  contactFromShared,
  MAX_SHARED_TEXT,
  SHARE_FILES_FIELD,
  SHARE_PATH,
  sharedContactSearch,
} from './features/clients/domain/sharedContact'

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

const manifest = self.__WB_MANIFEST

async function broadcast(message: Record<string, unknown>) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  for (const client of clients) client.postMessage(message)
}

// Download progress of an update (`PWA_UPDATE_PROGRESS`): files missing from the precache vs
// files stored so far. Counting and downloading overlap, so the total never drops below done.
const download = { active: false, total: 0, done: 0, sentAt: 0 }

function reportProgress(force = false) {
  const now = Date.now()
  if (!force && now - download.sentAt < 120) return
  download.sentAt = now
  void broadcast({
    type: 'PWA_UPDATE_PROGRESS',
    done: download.done,
    total: Math.max(download.total, download.done),
  })
}

addPlugins([
  {
    cacheDidUpdate: () => {
      if (download.active) {
        download.done += 1
        reportProgress(download.done >= download.total)
      }
      return Promise.resolve()
    },
  },
])

self.addEventListener('install', (event) => {
  download.active = true
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheNames.precache)
      let missing = 0
      for (const entry of manifest) {
        const key = getCacheKeyForURL(typeof entry === 'string' ? entry : entry.url)
        if (!key || !(await cache.match(key))) missing += 1
      }
      download.total = missing
      reportProgress(true)
    })(),
  )
})

self.addEventListener('activate', () => {
  download.active = false
})

precacheAndRoute(manifest)
cleanupOutdatedCaches()

registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/^\/api\//, /^\/q\//],
  }),
)

async function readShare(request: Request): Promise<string> {
  const form = await request.formData()
  const texts: string[] = []
  for (const value of form.getAll(SHARE_FILES_FIELD)) {
    if (value instanceof File && value.size <= MAX_SHARED_TEXT) texts.push(await value.text())
  }
  for (const field of ['title', 'text', 'url']) {
    const value = form.get(field)
    if (typeof value === 'string') texts.push(value)
  }
  return sharedContactSearch(contactFromShared(texts))
}

// Workbox routes only GET: the share POST is answered here with a 303 to the page.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (
    event.request.method !== 'POST' ||
    url.origin !== self.location.origin ||
    url.pathname !== SHARE_PATH
  ) {
    return
  }
  event.respondWith(
    readShare(event.request).then(
      (search) => Response.redirect(new URL(`${SHARE_PATH}?${search}`, url.origin).href, 303),
      () => Response.redirect(new URL(`${SHARE_PATH}?errore=1`, url.origin).href, 303),
    ),
  )
})

self.addEventListener('message', (event) => {
  const data = event.data as { type?: string } | null
  if (data?.type === 'SKIP_WAITING') void self.skipWaiting()
  if (data?.type === 'PWA_UPDATE_WHEN_SAFE') {
    event.waitUntil(
      (async () => {
        const checkClients = async () => {
          const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
          const checks = clients.map(
            (client) =>
              new Promise<boolean>((resolve) => {
                const channel = new MessageChannel()
                const timeout = setTimeout(() => {
                  channel.port1.close()
                  resolve(false)
                }, 2000)
                channel.port1.onmessage = (message: MessageEvent<unknown>) => {
                  clearTimeout(timeout)
                  channel.port1.close()
                  resolve(message.data === true)
                }
                client.postMessage({ type: 'PWA_UPDATE_SAFETY_CHECK' }, [channel.port2])
              }),
          )
          return clients.length > 0 && (await Promise.all(checks)).every(Boolean)
        }
        let safe = await checkClients()
        if (safe) {
          const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
          for (const client of clients) client.postMessage({ type: 'PWA_UPDATE_READY' })
          await new Promise((resolve) => setTimeout(resolve, 1500))
          safe = await checkClients()
          if (safe) {
            await self.skipWaiting()
          } else {
            const currentClients = await self.clients.matchAll({
              type: 'window',
              includeUncontrolled: true,
            })
            for (const client of currentClients)
              client.postMessage({ type: 'PWA_UPDATE_CANCELLED' })
          }
        }
        event.ports[0]?.postMessage(safe)
      })(),
    )
  }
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
