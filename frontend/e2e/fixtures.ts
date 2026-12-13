import AxeBuilder from '@axe-core/playwright'
import { expect, test as base, type Locator, type Page, type TestInfo } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

export const demo = { email: 'paola@studio.it', password: 'demo1234' }

export function isMobile(testInfo: TestInfo): boolean {
  return testInfo.project.name.startsWith('mobile')
}

/**
 * Picks a client in a ClientCombobox: the dropdown (desktop) or, on touch phones, the
 * full-screen list opened by the "Scegli il cliente" button.
 */
export async function chooseClient(
  page: Page,
  scope: Locator,
  query: string,
  name: RegExp,
  label = 'Cliente',
) {
  const combobox = scope.getByRole('combobox', { name: label })
  const button = scope.getByRole('button', { name: label, exact: true })
  // Wait for the editor to mount: isVisible() alone does not wait and races the dialog.
  await expect(combobox.or(button).first()).toBeVisible()
  if (await combobox.isVisible()) {
    await combobox.fill(query)
    await page.getByRole('option', { name }).click()
    return
  }
  await button.click()
  const picker = page.getByRole('dialog', { name: 'Cliente' })
  await picker.getByRole('searchbox').fill(query)
  await picker.getByRole('button', { name }).click()
  await expect(picker).toBeHidden()
}

/** Logs in through the real login form (mock API) and waits for the shell. */
export async function login(page: Page, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : '/login')
  await page.getByLabel('Email').fill(demo.email)
  await page.getByLabel('Password', { exact: true }).fill(demo.password)
  await page.getByRole('button', { name: 'Accedi', exact: true }).click()
  await expect(page.locator('#main')).toBeVisible()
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

/*
 * FormSelect (the app's dropdown, Radix Select): the trigger is a `combobox` button named by
 * its <label>; the options exist only while the list is open.
 */

/** The open list of a FormSelect. */
function openListOf(page: Page) {
  return page.getByRole('listbox')
}

/** Asserts the current value of a FormSelect (what `select.value` was). */
export async function expectSelectValue(trigger: Locator, value: string) {
  await expect(trigger).toHaveAttribute('data-value', value)
}

/** Opens the list, checks the option labels in order, closes it with Escape. */
export async function expectOptions(trigger: Locator, labels: (string | RegExp)[]) {
  const page = trigger.page()
  await trigger.click()
  const list = openListOf(page)
  await expect(list.getByRole('option')).toHaveText(labels)
  await page.keyboard.press('Escape')
  await expect(list).toBeHidden()
}

/** Picks an option by `{ label }` (accessible name) or `{ value }` (like `selectOption`). */
export async function pickOption(trigger: Locator, choice: { label: string } | { value: string }) {
  const page = trigger.page()
  await trigger.click()
  const list = openListOf(page)
  const option =
    'label' in choice
      ? list.getByRole('option', { name: choice.label, exact: true })
      : list.locator(`[role="option"][data-value="${choice.value}"]`)
  await option.click()
  await expect(list).toBeHidden()
}
