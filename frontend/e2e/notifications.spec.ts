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
  await login(page, '/impostazioni')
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
    await login(page, '/impostazioni')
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
    await login(page, '/impostazioni')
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
      title: 'Lezione in arrivo',
      data: {
        type: 'lessonStart',
        url: `/agenda?vista=giorno&data=${today}&sessione=5e550000-0000-4000-8000-000000000010`,
      },
    })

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

  test('includeAmount toggle under the daily summary saves and survives a reload', async ({
    page,
  }, testInfo) => {
    await login(page, '/impostazioni')
    const amount = page.getByRole('switch', { name: 'Incasso previsto nel testo' })
    await expect(amount).toBeChecked()
    await expect(page.getByText(/La modalità privacy dell'app non può nasconderlo/)).toBeVisible()
    await amount.click()
    await expect(amount).not.toBeChecked()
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
        dailySummary: { enabled: true, time: '07:30', includeAmount: false },
      })
    await page.reload()
    await expect(page.getByRole('switch', { name: 'Incasso previsto nel testo' })).not.toBeChecked()
    await shot(page, testInfo, 'settings-notifications-amount')
    await expectNoA11yViolations(page)
  })

  test('dailySummary off persists across a reload, lessonStart untouched', async ({ page }) => {
    await login(page, '/impostazioni')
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
        dailySummary: { enabled: false, time: '07:30', includeAmount: true },
      })

    await page.reload()
    await expect(page.getByRole('switch', { name: 'Riepilogo della giornata' })).not.toBeChecked()
    await expect(lesson).toBeChecked()
  })
})
