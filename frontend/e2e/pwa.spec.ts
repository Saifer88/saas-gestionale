import { expect, login, test } from './fixtures'
import { loadEnv } from 'vite'

const appName = loadEnv('mock', process.cwd(), '').VITE_BUILD_REF === 'master'
  ? 'Gestionale Dev'
  : 'Gestionale'

interface ManifestIcon {
  src: string
  sizes: string
  type: string
  purpose?: string
}

interface Manifest {
  id: string
  name: string
  short_name: string
  lang: string
  start_url: string
  scope: string
  display: string
  background_color: string
  theme_color: string
  icons: ManifestIcon[]
  shortcuts: { name: string; url: string }[]
}

test.describe('PWA', () => {
  test.beforeEach(({ page: _page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-light', 'PWA checks run once (desktop-light)')
  })

  test('manifest has the app fields and every icon is a PNG', async ({ page, request }) => {
    await page.goto('/login')
    const href = await page.locator('link[rel="manifest"]').getAttribute('href')
    expect(href).toBeTruthy()
    const response = await request.get(href ?? '/manifest.webmanifest')
    expect(response.status()).toBe(200)
    const manifest = (await response.json()) as Manifest
    expect(manifest).toMatchObject({
      id: '/',
      name: appName,
      short_name: appName,
      lang: 'it',
      start_url: '/panoramica',
      scope: '/',
      display: 'standalone',
      background_color: '#fbf9f6',
      theme_color: '#a26a37',
    })
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute(
      'content',
      appName,
    )
    expect(manifest.shortcuts.map((s) => [s.name, s.url])).toEqual([
      ['Agenda', '/agenda'],
      ['Clienti', '/clienti'],
      ['Spese', '/spese'],
      ['Servizi', '/servizi'],
    ])
    const sizes = manifest.icons.map(
      (icon) => `${icon.sizes}${icon.purpose ? ` ${icon.purpose}` : ''}`,
    )
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512', '512x512 maskable']))
    for (const icon of manifest.icons) {
      const image = await request.get(`/${icon.src.replace(/^\//, '')}`)
      expect(image.status(), icon.src).toBe(200)
      expect(image.headers()['content-type'], icon.src).toContain('image/png')
    }
    for (const path of ['/apple-touch-icon-180x180.png', '/favicon.ico']) {
      expect((await request.get(path)).status(), path).toBe(200)
    }
  })

  test('service worker activates and the shell opens offline', async ({ page, context }) => {
    await login(page)
    const scope = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready
      return registration.active ? registration.scope : null
    })
    expect(scope).toBe(new URL('/', page.url()).href)

    // The first visit is not controlled yet (no clients.claim): reload to be served by the SW.
    await page.reload()
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true)

    await context.setOffline(true)
    try {
      await page.goto('/clienti')
      await expect(page.getByRole('navigation', { name: 'Navigazione principale' })).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Clienti', level: 1 })).toBeVisible()
    } finally {
      await context.setOffline(false)
    }
  })
})
