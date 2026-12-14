import type { Page } from '@playwright/test'
import { expect, expectNoA11yViolations, isMobile, login, shot, test } from './fixtures'
const KEY = 'gestionale.hideAmounts'
const ids = {
  groupToday: '5e550000-0000-4000-8000-000000000013',
  martinaToday: '5e550000-0000-4000-8000-000000000010',
  martina: 'c1e00000-0000-4000-8000-000000000001',
  martinaPackage: '9ac00000-0000-4000-8000-000000000002',
  pilatesCourse: 'c0c00000-0000-4000-8000-000000000001',
}
/** The one global toggle: header button (< lg) or sidebar row (≥ lg). */
/** (The other breakpoint's copy is `display: none`.) */
const toggle = (page: Page) => page.locator('[data-testid="privacy-toggle"]:visible')
async function setHidden(page: Page, hidden: boolean) {
  const button = toggle(page)
  if ((await button.getAttribute('aria-pressed')) !== String(hidden)) await button.click()
  await expect(button).toHaveAttribute('aria-pressed', String(hidden))
}
/**
 * Everything amount-like left in the DOM: text nodes, attributes (except form control values,
 * which are what the user types), and the page title. Money is rendered as "12,50 €".
 */
async function amountLeaks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const money = /\d,\d{2}(?!\d)|€\s*\d|\d\s*€/
    const found: string[] = []
    if (money.test(document.title)) found.push(`title: ${document.title}`)
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement
      if (!parent || ['SCRIPT', 'STYLE', 'TEXTAREA'].includes(parent.tagName)) continue
      const text = node.textContent ?? ''
      if (money.test(text)) found.push(`text: ${text.trim()}`)
    }
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      for (const attr of Array.from(el.attributes)) {
        // Form-control hints (`placeholder`) are not data.
        if (['value', 'placeholder', 'class', 'style'].includes(attr.name)) continue
        if (money.test(attr.value)) found.push(`${el.tagName}[${attr.name}]: ${attr.value}`)
      }
    }
    return found
  })
}
async function expectHidden(page: Page) {
  expect(await amountLeaks(page)).toEqual([])
}
test.describe('privacy mode', () => {
  test('toggle: placement, aria-pressed, keyboard, persistence, cross-page', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo)
    await login(page, '/clienti')
    const button = toggle(page)
    await expect(button).toBeVisible()
    await expect(button).toHaveCount(1)
    await expect(button).toHaveAccessibleName('Nascondi importi')
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    const box = await button.boundingBox()
    expect(box?.height).toBeGreaterThanOrEqual(44)
    expect(box?.width).toBeGreaterThanOrEqual(44)
    // Placement: sticky header on phones, sidebar on desktop.
    if (mobile) {
      await expect(page.locator('div.sticky').getByTestId('privacy-toggle')).toBeVisible()
    } else {
      await expect(page.getByTestId('sidebar').getByTestId('privacy-toggle')).toBeVisible()
    }
    // Keyboard: Space/Enter toggle, focus ring is visible.
    await button.focus()
    await expect(button).toBeFocused()
    await expect(button).toHaveCSS('--tw-ring-shadow', /.+/)
    await page.keyboard.press('Space')
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Enter')
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(button).toHaveAccessibleName('Nascondi importi')
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe('1')
    await expectNoA11yViolations(page)
    // Persists after a reload (no flash: the first render already masks).
    await page.reload()
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('client-row').first()).toBeVisible()
    await expectHidden(page)
    // Cross-page (client-side navigation).
    await page.goto('/spese')
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('expense-row').first()).toBeVisible()
    await expectHidden(page)
    // Detail pages with a back button keep the control reachable.
    await page.goto(`/clienti/${ids.martina}`)
    await expect(page.getByTestId('client-balance')).toBeVisible()
    await expect(toggle(page)).toBeVisible()
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true')
    await setHidden(page, false)
    await expect(page.getByTestId('client-balance')).toContainText('€')
    await expect(page.getByTestId('client-balance')).toContainText(/\d,\d{2}/)
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBeNull()
  })
  test('a second tab follows the preference (storage event)', async ({ page, context }) => {
    await login(page, '/servizi')
    const other = await context.newPage()
    await other.goto('/servizi')
    await expect(page.getByTestId('service-card').first()).toBeVisible()
    await expect(other.getByTestId('service-card').first()).toBeVisible()
    await setHidden(other, true)
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true')
    await expectHidden(page)
    await other.close()
  })
  test('it is a device preference: logout keeps it, first launch is visible', async ({
    page,
  }, testInfo) => {
    await login(page, '/impostazioni/privacy')
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false')
    const settingsSwitch = page.getByRole('switch', { name: 'Nascondi importi' })
    await expect(settingsSwitch).toBeVisible()
    await page.getByRole('button', { name: 'Informazioni: Nascondi importi' }).click()
    await expect(page.getByTestId('info-tip-content')).toContainText('Vale solo su questo dispositivo')
    await page.keyboard.press('Escape')
    await settingsSwitch.click()
    await expect(settingsSwitch).toBeChecked()
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true')
    await shot(page, testInfo, 'settings-hidden')
    await expectNoA11yViolations(page)
    if (isMobile(testInfo)) {
      await page.getByRole('main').getByRole('button', { name: 'Esci' }).click()
    } else {
      await page.getByTestId('sidebar').getByRole('button', { name: 'Esci' }).click()
    }
    await page
      .getByRole('alertdialog', { name: "Uscire dall'account?" })
      .getByRole('button', { name: 'Esci' })
      .click()
    await expect(page).toHaveURL(/\/login$/)
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe('1')
  })
  test('nothing amount-like in the DOM while hidden, on every main screen', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000)
    const mobile = isMobile(testInfo)
    await login(page, '/clienti')
    const screens: { name: string; url: string; ready: () => Promise<void> }[] = [
      {
        name: 'clients-list',
        url: '/clienti',
        ready: () => expect(page.getByTestId('client-row').first()).toBeVisible(),
      },
      {
        name: 'client-detail',
        url: `/clienti/${ids.martina}`,
        ready: () => expect(page.getByTestId('client-balance')).toBeVisible(),
      },
      {
        name: 'packages-list',
        url: '/pacchetti',
        ready: () => expect(page.getByTestId('package-row').first()).toBeVisible(),
      },
      {
        name: 'package-detail',
        url: `/pacchetti/${ids.martinaPackage}`,
        ready: () =>
          expect(
            page.getByRole('heading', { level: 1, name: 'Pacchetto da 10 lezioni' }),
          ).toBeVisible(),
      },
      {
        name: 'agenda-day',
        url: '/agenda?vista=giorno',
        ready: () => expect(page.getByTestId('period-totals')).toBeVisible(),
      },
      {
        name: 'agenda-week',
        url: '/agenda?vista=settimana',
        ready: () => expect(page.getByTestId(mobile ? 'week-list' : 'week-grid')).toBeVisible(),
      },
      {
        name: 'agenda-month',
        url: '/agenda?vista=mese',
        ready: () => expect(page.getByTestId('month-view')).toBeVisible(),
      },
      {
        name: 'session-detail',
        url: `/agenda?vista=giorno&sessione=${ids.groupToday}`,
        ready: () => expect(page.getByRole('dialog')).toBeVisible(),
      },
      {
        name: 'expenses',
        url: '/spese',
        ready: () => expect(page.getByTestId('expense-row').first()).toBeVisible(),
      },
      {
        name: 'services',
        url: '/servizi',
        ready: () => expect(page.getByTestId('service-card').first()).toBeVisible(),
      },
      {
        name: 'courses-list',
        url: '/corsi',
        ready: () => expect(page.getByRole('heading', { level: 1, name: 'Corsi' })).toBeVisible(),
      },
      {
        name: 'course-detail',
        url: `/corsi/${ids.pilatesCourse}`,
        ready: () => expect(page.getByRole('main')).toContainText('Pilates'),
      },
      {
        name: 'settings',
        url: '/impostazioni',
        ready: () =>
          expect(page.getByRole('heading', { level: 1, name: 'Impostazioni' })).toBeVisible(),
      },
    ]
    for (const hidden of [false, true]) {
      for (const screen of screens) {
        await page.goto(screen.url)
        await screen.ready()
        await setHidden(page, hidden)
        await page.waitForTimeout(200)
        if (hidden) {
          const leaks = await amountLeaks(page)
          expect(leaks, `${screen.name} leaks amounts while hidden`).toEqual([])
        }
        await shot(page, testInfo, `${screen.name}-${hidden ? 'hidden' : 'visible'}`)
        if (hidden) await expectNoA11yViolations(page)
      }
    }
    // Agenda: the white/black ratio bar is neutral while hidden.
    await page.goto('/agenda?vista=giorno')
    await expect(page.getByTestId('period-totals')).toBeVisible()
    if (mobile) await page.getByTestId('period-totals').getByRole('button').first().click()
    await expect(page.getByTestId('totals-ratio-hidden')).toBeVisible()
    await expect(page.getByTestId('totals-ratio')).toHaveCount(0)
  })
  test('quick peek: reveals one amount, auto re-hides, never changes the toggle', async ({
    page,
  }) => {
    await login(page, '/servizi')
    await expect(page.getByTestId('service-card').first()).toBeVisible()
    await setHidden(page, true)
    const masks = page.getByRole('button', { name: 'Importo nascosto' })
    const total = await masks.count()
    expect(total).toBeGreaterThan(1)
    await masks.first().focus()
    await page.keyboard.press('Enter')
    const peek = page.getByTestId('amount-peek')
    await expect(peek).toHaveCount(1)
    await expect(peek).toContainText(/\d,\d{2}\s?€/)
    await expect(page.getByRole('button', { name: 'Importo nascosto' })).toHaveCount(total - 1)
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true')
    // About 5 s later it is masked again.
    await expect(peek).toHaveCount(0, { timeout: 8_000 })
    await expect(page.getByRole('button', { name: 'Importo nascosto' })).toHaveCount(total)
    await expectHidden(page)
    // Press again to hide earlier.
    await masks.first().click()
    await expect(page.getByTestId('amount-peek')).toHaveCount(1)
    await page.getByTestId('amount-peek').click()
    await expect(page.getByTestId('amount-peek')).toHaveCount(0)
  })
  test('masked amounts inside clickable rows keep the row action', async ({ page }) => {
    await login(page, '/clienti')
    await setHidden(page, true)
    const row = page.getByTestId('client-row').filter({ hasText: 'Martina Rossi' })
    await expect(row.getByRole('img', { name: 'Importo nascosto' })).toBeVisible()
    await expect(row.getByRole('button')).toHaveCount(0)
    await row.getByRole('img', { name: 'Importo nascosto' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Martina Rossi' })).toBeVisible()
    // Expenses: the row is an edit button.
    await page.goto('/spese')
    const expense = page.getByTestId('expense-row').first()
    await expect(expense).toBeVisible()
    await expense.getByRole('img', { name: 'Importo nascosto' }).first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
  })
  test('inputs show what is typed; derived text around them stays masked', async ({ page }) => {
    await login(page, '/spese')
    await setHidden(page, true)
    await page.getByRole('button', { name: 'Nuova spesa' }).first().click()
    const editor = page.getByRole('dialog', { name: 'Nuova spesa' })
    await expect(editor).toBeVisible()
    const amount = editor.getByLabel('Importo (€)')
    await amount.fill('1234,56')
    await expect(amount).toHaveValue('1234,56')
    expect(await amountLeaks(page)).toEqual([])
    // Rate editor: the price input of an existing rate is shown, the card behind is masked.
    await page.keyboard.press('Escape')
    await page.goto('/servizi')
    await expect(page.getByTestId('service-card').first()).toBeVisible()
    await expectHidden(page)
  })
})
