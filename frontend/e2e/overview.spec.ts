import type { Page } from '@playwright/test'
import { expect, expectNoA11yViolations, isMobile, login, shot, test } from './fixtures'

/** Amount-like text left in the DOM ("12,50 €"), same check as privacy.spec. */
function amountLeaks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const money = /\d,\d{2}(?!\d)|€\s*\d|\d\s*€/
    const found: string[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement
      if (!parent || ['SCRIPT', 'STYLE'].includes(parent.tagName)) continue
      const text = node.textContent ?? ''
      if (money.test(text)) found.push(text.trim())
    }
    return found
  })
}

test.describe('panoramica', () => {
  test.beforeEach(async ({ page }) => {
    // 08:00 today: the seed's 09:00 lesson is still ahead, so nothing of today is muted yet.
    const now = new Date()
    now.setHours(8, 0, 0, 0)
    await page.clock.setFixedTime(now)
  })

  test('renders the overview, accessible, with the dedicated desktop layout', async ({
    page,
  }, testInfo) => {
    await login(page)
    await expect(page).toHaveURL(/\/panoramica$/)
    await expect(page.getByRole('heading', { name: 'Panoramica', level: 1 })).toBeVisible()
    const today = page.getByTestId('overview-today')
    await expect(today.getByTestId('overview-appointment').first()).toBeVisible()
    await expect(page.getByTestId('overview-income')).toBeVisible()
    await expect(page.getByTestId('overview-week')).toBeVisible()
    await expect(page.getByTestId('overview-unpaid')).toBeVisible()

    const todayBox = await today.boundingBox()
    const incomeBox = await page.getByTestId('overview-income').boundingBox()
    if (!todayBox || !incomeBox) throw new Error('missing boxes')
    // No horizontal overflow (long names truncate instead of widening the page).
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    if (isMobile(testInfo)) {
      // One column, appointments first.
      expect(todayBox.y).toBeLessThan(incomeBox.y)
      expect(Math.abs(todayBox.x - incomeBox.x)).toBeLessThanOrEqual(1)
    } else {
      // Counters on the left (2/3), appointments on the right (1/3), side by side.
      expect(todayBox.x).toBeGreaterThan(incomeBox.x + incomeBox.width - 1)
      expect(Math.abs(todayBox.y - incomeBox.y)).toBeLessThan(80)
    }
    await shot(page, testInfo, 'overview')
    await expectNoA11yViolations(page)
  })

  test('360px phone: no horizontal overflow', async ({ page }, testInfo) => {
    test.skip(!isMobile(testInfo), 'narrow phone layout')
    await page.setViewportSize({ width: 360, height: 740 })
    await login(page)
    await expect(page.getByTestId('overview-today')).toBeVisible()
    expect(await page.evaluate(() => window.innerWidth)).toBe(360)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  })

  test('privacy mode hides every amount on the overview', async ({ page }, testInfo) => {
    await login(page)
    await expect(page.getByTestId('overview-income')).toBeVisible()
    expect((await amountLeaks(page)).length).toBeGreaterThan(0)
    await page.locator('[data-testid="privacy-toggle"]:visible').click()
    await expect(
      page.getByTestId('overview-income').getByTestId('amount-mask').first(),
    ).toBeVisible()
    expect(await amountLeaks(page)).toEqual([])
    await shot(page, testInfo, 'overview-private')
    await expectNoA11yViolations(page)
  })

  test('shortcut opens the appointment editor', async ({ page }) => {
    await login(page)
    await page.getByRole('link', { name: 'Nuovo appuntamento', exact: true }).click()
    await expect(page).toHaveURL(/\/agenda\?appuntamento=new$/)
    await expect(page.getByRole('dialog', { name: 'Nuovo appuntamento' })).toBeVisible()
  })

  test('an appointment row opens the Agenda day with the session sheet', async ({ page }) => {
    await login(page)
    const row = page.getByTestId('overview-today').getByRole('link').first()
    await expect(row).toBeVisible()
    await row.click()
    await expect(page).toHaveURL(/\/agenda\?vista=giorno&data=\d{4}-\d{2}-\d{2}&sessione=/)
    await expect(page.getByTestId('session-status')).toBeVisible()
  })
})
