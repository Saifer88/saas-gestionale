import { defineConfig, devices } from '@playwright/test'

/**
 * E2E against the prod-like mock build (`npm run build:mock && npm run preview:mock`).
 * Chromium only; four projects = mobile/desktop × light/dark.
 */
const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }
const port = process.env.E2E_PORT ?? '4173'

export default defineConfig({
  testDir: './e2e',
  testIgnore: '**/postgres/**',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: `http://localhost:${port}`,
    locale: 'it-IT',
    timezoneId: 'Europe/Rome',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'mobile-light', use: { ...devices['Pixel 7'], colorScheme: 'light' } },
    { name: 'mobile-dark', use: { ...devices['Pixel 7'], colorScheme: 'dark' } },
    { name: 'desktop-light', use: { ...desktop, colorScheme: 'light' } },
    { name: 'desktop-dark', use: { ...desktop, colorScheme: 'dark' } },
  ],
  webServer: {
    command: `npm run build:mock && npm run preview:mock -- --port ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
})
