import AxeBuilder from '@axe-core/playwright'
import { expect, test as base, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

export const demo = { email: 'paola@studio.it', password: 'demo1234' }

export function isMobile(testInfo: TestInfo): boolean {
  return testInfo.project.name.startsWith('mobile')
}

/** Logs in through the real login form (mock API) and waits for the shell. */
export async function login(page: Page, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : '/login')
  await page.getByLabel('Email').fill(demo.email)
  await page.getByLabel('Password', { exact: true }).fill(demo.password)
  await page.getByRole('button', { name: 'Accedi', exact: true }).click()
  await expect(page.getByRole('navigation', { name: 'Navigazione principale' })).toBeVisible()
}

/** Full-page screenshot to `${SCREENSHOT_DIR}/<project>-<name>.png`. */
export async function shot(page: Page, testInfo: TestInfo, name: string) {
  const dir = process.env.SCREENSHOT_DIR ?? join('test-results', 'screenshots')
  mkdirSync(dir, { recursive: true })
  // Let route/theme transitions settle.
  await page.waitForTimeout(350)
  await page.screenshot({ path: join(dir, `${testInfo.project.name}-${name}.png`), fullPage: true })
}

/** Fails on serious/critical axe violations (WCAG 2.1 A/AA). */
export async function expectNoA11yViolations(page: Page) {
  await page.waitForTimeout(300)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  const blocking = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  )
  const summary = blocking.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    targets: v.nodes.slice(0, 5).map((n) => n.target.join(' ')),
  }))
  expect(summary, JSON.stringify(summary, null, 2)).toEqual([])
}

export const test = base
export { expect }
