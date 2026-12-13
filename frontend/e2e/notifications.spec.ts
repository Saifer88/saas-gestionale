import type { Page } from '@playwright/test'
import { expect, expectNoA11yViolations, login, shot, test } from './fixtures'

const ENDPOINT = 'https://push.example.test/e2e-device'

/**
 * Headless Chromium has no push service: stub the PushManager so subscribing returns a fake
 * subscription (kept across reloads in sessionStorage, like a real one would be).
 */
async function stubPushManager(page: Page) {
  await page.addInitScript((endpoint: string) => {
    const KEY = 'e2e.push-subscription'
    const fake = {
      endpoint,
      expirationTime: null,
      options: { userVisibleOnly: true, applicationServerKey: null },
      getKey: () => null,
      toJSON: () => ({
        endpoint,
        expirationTime: null,
        keys: { p256dh: 'e2e-p256dh', auth: 'e2e-auth' },
      }),
      unsubscribe: () => {
        sessionStorage.removeItem(KEY)
        return Promise.resolve(true)
      },
    } as unknown as PushSubscription
    // Headless Chromium reports Notification.permission 'denied' even after grantPermissions
    // (only navigator.permissions reflects the grant): mirror the granted permission.
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' })
    Notification.requestPermission = () => Promise.resolve('granted')
    PushManager.prototype.subscribe = function subscribe() {
      sessionStorage.setItem(KEY, '1')
      return Promise.resolve(fake)
    }
    PushManager.prototype.getSubscription = function getSubscription() {
      return Promise.resolve(sessionStorage.getItem(KEY) ? fake : null)
    }
  }, ENDPOINT)
}

function mockSubscriptions(page: Page) {
  return page.evaluate(() => {
    const raw = sessionStorage.getItem('gestionale.mockdb.v2')
    const db = raw ? (JSON.parse(raw) as { pushSubscriptions: { endpoint: string }[] }) : null
    return db?.pushSubscriptions.map((s) => s.endpoint) ?? []
  })
}

test('language select opens its list under the trigger', async ({ page }) => {
  await login(page, '/impostazioni/lingua')
  const trigger = page.getByRole('combobox', { name: "Lingua dell'app" })
  // Keep a handle: once open, Radix hides the rest of the page from the accessibility tree,
  // and the click may scroll the page, so the trigger is measured after opening.
  const handle = await trigger.elementHandle()
  await trigger.click()
  const list = page.getByRole('listbox')
  await expect(list).toBeVisible()
  // Let the open animation settle before measuring.
  await page.waitForTimeout(400)
  const t = await handle.boundingBox()
  const l = await list.boundingBox()
  const viewport = page.viewportSize()
  if (!t || !l || !viewport) throw new Error('missing bounding boxes')
  expect(l.y).toBeGreaterThanOrEqual(t.y + t.height - 1)
  expect(l.x).toBeGreaterThanOrEqual(0)
  expect(l.x + l.width).toBeLessThanOrEqual(viewport.width + 1)
  expect(Math.abs(l.x - t.x)).toBeLessThanOrEqual(8)
})

test.describe('notification settings', () => {
  test.beforeEach(async ({ context, page, baseURL }) => {
    if (!baseURL) throw new Error('Missing Playwright baseURL')
    await context.grantPermissions(['notifications'], { origin: baseURL })
    await stubPushManager(page)
  })

  test('device switch subscribes this device and posts the subscription', async ({
    page,
  }, testInfo) => {
    await login(page, '/impostazioni/notifiche')
    const device = page.getByRole('switch', { name: 'Notifiche su questo dispositivo' })
    await expect(device).toBeEnabled()
    await expect(device).not.toBeChecked()

    await device.click()
    // Mocks run in-page (no network request to wait for): assert through the mock db.
    await expect(device).toBeChecked()
    await expect.poll(() => mockSubscriptions(page)).toEqual([ENDPOINT])
    await expect(page.getByTestId('push-device')).toHaveAttribute('data-state', 'subscribed')
    // The mock answers `testEnabled: true`: one test button per notification type.
    const tests = page.getByRole('group', { name: 'Invia notifica di prova' })
    await expect(tests.getByRole('button')).toHaveText([
      'Prova: inizio lezione',
      'Prova: riepilogo',
    ])

    await page.reload()
    await expect(
      page.getByRole('switch', { name: 'Notifiche su questo dispositivo' }),
    ).toBeChecked()

    await shot(page, testInfo, 'settings-notifications')
    await expectNoA11yViolations(page)

    await page.getByRole('switch', { name: 'Notifiche su questo dispositivo' }).click()
    await expect(
      page.getByRole('switch', { name: 'Notifiche su questo dispositivo' }),
    ).not.toBeChecked()
    await expect.poll(() => mockSubscriptions(page)).toEqual([])
  })

  test('test notification deep-links into the Agenda and opens the session sheet', async ({
    page,
  }, testInfo) => {
    // 08:00 today: the seed's 09:00 PLANNED lesson (Martina) is the next one.
    const now = new Date()
    now.setHours(8, 0, 0, 0)
    await page.clock.setFixedTime(now)
    // Record what the app hands to showNotification (headless Chromium shows nothing).
    await page.addInitScript(() => {
      ServiceWorkerRegistration.prototype.showNotification = function showNotification(
        title: string,
        options?: NotificationOptions,
      ) {
        sessionStorage.setItem('e2e.notification', JSON.stringify({ title, ...options }))
        return Promise.resolve()
      }
    })
    await login(page, '/impostazioni/notifiche')
    await page.getByRole('switch', { name: 'Notifiche su questo dispositivo' }).click()
    await page.getByRole('button', { name: 'Prova: inizio lezione' }).click()
    await expect(page.getByText('Notifica accettata dal servizio push')).toBeVisible()

    // The browser time zone (playwright.config `timezoneId`) decides "today".
    const today = await page.evaluate(() => {
      const date = new Date()
      const pad = (n: number) => String(n).padStart(2, '0')
      return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    })
    const notification = await page.evaluate(() => {
      const raw = sessionStorage.getItem('e2e.notification')
      return raw
        ? (JSON.parse(raw) as { title: string; data: { url: string; type: string } })
        : null
    })
    expect(notification).toMatchObject({
      title: 'Sessione Rossi in arrivo',
      icon: '/pwa-192x192.png',
      badge: '/notification-badge-96x96.png',
      data: {
        type: 'lessonStart',
        url: `/agenda?vista=giorno&data=${today}&sessione=5e550000-0000-4000-8000-000000000010`,
      },
    })

    const badge = await page.evaluate(async () => {
      const image = new Image()
      image.src = '/notification-badge-96x96.png'
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Cannot inspect notification badge pixels')
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
      let visiblePixels = 0
      let coloredPixels = 0
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]) {
          visiblePixels++
          if (data[i] !== 255 || data[i + 1] !== 255 || data[i + 2] !== 255) coloredPixels++
        }
      }
      return {
        width: canvas.width,
        height: canvas.height,
        coverage: visiblePixels / (canvas.width * canvas.height),
        coloredPixels,
        cornerAlpha: data[3],
        centerAlpha: data[(48 * canvas.width + 48) * 4 + 3],
      }
    })
    expect(badge).toMatchObject({
      width: 96,
      height: 96,
      coloredPixels: 0,
      cornerAlpha: 0,
      centerAlpha: 255,
    })
    expect(badge.coverage).toBeGreaterThan(0.1)
    expect(badge.coverage).toBeLessThan(0.6)

    // The service worker's notificationclick navigates the open window to data.url
    // (same-origin path, src/sw.ts): do the same here.
    await page.goto(notification?.data.url ?? '/')
    const detail = page.getByRole('dialog', { name: 'Personal training' })
    await expect(detail).toBeVisible()
    await expect(detail.getByTestId('session-status')).toHaveText('Programmata')
    await expect(detail).toContainText('Martina Rossi')
    await shot(page, testInfo, 'notification-deep-link')
    await expectNoA11yViolations(page)
  })

  test('daily summary always shows earnings and the actual first start and latest end', async ({
    page,
  }, testInfo) => {
    await page.addInitScript(() => {
      ServiceWorkerRegistration.prototype.showNotification = function showNotification(
        title: string,
        options?: NotificationOptions,
      ) {
        sessionStorage.setItem('e2e.notification', JSON.stringify({ title, ...options }))
        return Promise.resolve()
      }
    })
    await login(page, '/impostazioni/notifiche')
    await page.getByRole('switch', { name: 'Notifiche su questo dispositivo' }).click()
    await expect(
      page.getByRole('switch', { name: 'Notifiche su questo dispositivo' }),
    ).toBeChecked()
    await page.evaluate(() => {
      const raw = sessionStorage.getItem('gestionale.mockdb.v2')
      if (!raw) throw new Error('Missing mock database')
      const db = JSON.parse(raw) as {
        sessions: { id: string; startDate: string; durationMinutes: number; status: string }[]
        participants: {
          id: string
          sessionId: string
          packageId: string | null
          priceCents: number
        }[]
        notificationPreferences: { dailySummary: { includeAmount: boolean } }
      }
      const session = db.sessions[0]
      const participant = db.participants[0]
      if (!session || !participant) throw new Error('Missing mock fixtures')
      const date = new Date()
      const pad = (n: number) => String(n).padStart(2, '0')
      const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
      db.sessions = [
        {
          ...session,
          id: 'early',
          startDate: `${day}T09:00:00`,
          durationMinutes: 360,
          status: 'PLANNED',
        },
        {
          ...session,
          id: 'later',
          startDate: `${day}T12:00:00`,
          durationMinutes: 60,
          status: 'PLANNED',
        },
        { ...session, id: 'cancelled', startDate: `${day}T18:00:00`, status: 'CANCELLED' },
      ]
      db.participants = [
        {
          ...participant,
          id: 'early-participant',
          sessionId: 'early',
          packageId: null,
          priceCents: 5000,
        },
        {
          ...participant,
          id: 'later-participant',
          sessionId: 'later',
          packageId: null,
          priceCents: 2000,
        },
      ]
      db.notificationPreferences.dailySummary.includeAmount = false
      sessionStorage.setItem('gestionale.mockdb.v2', JSON.stringify(db))
    })
    await page.goto('/impostazioni/privacy')
    const privacy = page.getByRole('switch', { name: 'Nascondi importi', exact: true })
    await privacy.click()
    await expect(privacy).toBeChecked()
    await page.goto('/impostazioni/notifiche')
    await expect(page.getByRole('switch', { name: 'Incasso previsto nel testo' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Prova: riepilogo' }).click()
    await expect(page.getByText('Notifica accettata dal servizio push')).toBeVisible()
    expect(
      await page.evaluate(() => {
        const notification: unknown = JSON.parse(
          sessionStorage.getItem('e2e.notification') ?? 'null',
        )
        return notification
      }),
    ).toMatchObject({
      title: 'Oggi € 70,00 per 2 appuntamenti',
      body: 'inizi alle 09:00, finisci alle 15:00',
    })
    await shot(page, testInfo, 'settings-notifications-summary')
    await expectNoA11yViolations(page)
  })

  test('dailySummary off persists across a reload, lessonStart untouched', async ({ page }) => {
    await login(page, '/impostazioni/notifiche')
    const summary = page.getByRole('switch', { name: 'Riepilogo della giornata' })
    const lesson = page.getByRole('switch', { name: 'Inizio lezione' })
    await expect(summary).toBeChecked()
    await summary.click()
    await expect(summary).not.toBeChecked()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const raw = sessionStorage.getItem('gestionale.mockdb.v2')
          return raw
            ? (JSON.parse(raw) as { notificationPreferences: unknown }).notificationPreferences
            : null
        }),
      )
      .toEqual({
        lessonStart: { enabled: true, minutesBefore: 15 },
        dailySummary: { enabled: false, minutesBefore: 30, time: '07:30', includeAmount: true },
      })

    await page.reload()
    await expect(page.getByRole('switch', { name: 'Riepilogo della giornata' })).not.toBeChecked()
    await expect(lesson).toBeChecked()
  })
})
