import type { Page } from '@playwright/test'
import { expect, expectNoA11yViolations, isMobile, login, shot, test } from './fixtures'

/**
 * Amount-like text left in the DOM ("12,50 €"), same check as privacy.spec, except percentages
 * ("26,07%" is a tax rate, not an amount). Text and attributes.
 */
function amountLeaks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const money = /\d,\d{2}(?![\d%])|€\s*\d|\d\s*€/
    const found: string[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement
      if (!parent || ['SCRIPT', 'STYLE'].includes(parent.tagName)) continue
      const text = node.textContent ?? ''
      if (money.test(text)) found.push(text.trim())
    }
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      for (const attr of Array.from(el.attributes)) {
        if (attr.name === 'class' || attr.name === 'style' || attr.name === 'd') continue
        if (money.test(attr.value)) found.push(`${el.tagName}[${attr.name}]: ${attr.value}`)
      }
    }
    return found
  })
}

const SECTIONS = [
  'overview-unpaid',
  'overview-period',
  'overview-income',
  'overview-expenses',
  'overview-personal',
  'overview-best',
] as const

const SHOTS = process.env.SCREENSHOT_DIR

async function setHidden(page: Page, hidden: boolean) {
  const toggle = page.locator('[data-testid="privacy-toggle"]:visible')
  const pressed = (await toggle.getAttribute('aria-pressed')) === 'true'
  if (pressed !== hidden) await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', String(hidden))
}

/** The open explanation popover (a closing one may still be animating out). */
function openTip(page: Page) {
  return page.locator('[data-testid="info-tip-content"][data-state="open"]')
}

async function box(page: Page, id: string) {
  const b = await page.getByTestId(id).boundingBox()
  if (!b) throw new Error(`missing box ${id}`)
  return b
}

test.describe('panoramica', () => {
  test.beforeEach(async ({ page }) => {
    const now = new Date()
    now.setHours(8, 0, 0, 0)
    await page.clock.setFixedTime(now)
  })

  test('every section of the old overview, no appointments, dedicated layouts', async ({
    page,
  }, testInfo) => {
    await login(page)
    await expect(page).toHaveURL(/\/panoramica$/)
    await expect(page.getByRole('heading', { name: 'Panoramica', level: 1 })).toBeVisible()
    for (const id of SECTIONS) await expect(page.getByTestId(id)).toBeVisible()
    for (const id of ['overview-today', 'overview-tomorrow', 'overview-week']) {
      await expect(page.getByTestId(id)).toHaveCount(0)
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)

    const unpaid = await box(page, 'overview-unpaid')
    const income = await box(page, 'overview-income')
    const expenses = await box(page, 'overview-expenses')
    for (const section of ['overview-income', 'overview-expenses']) {
      const monthAmount = await page.getByTestId(`${section}-month`).locator('dd').boundingBox()
      const yearAmount = await page.getByTestId(`${section}-year`).locator('dd').boundingBox()
      expect(Math.abs(monthAmount!.y - yearAmount!.y)).toBeLessThan(1)
    }
    const month = page.getByRole('figure', { name: 'Il mese in cifre' })
    const year = page.getByRole('figure', { name: 'L’anno in cifre' })
    await expect(month).toBeVisible()
    await expect(year).toBeVisible()
    const yearBox = (await year.boundingBox())!
    const cashFlow = await box(page, 'overview-personal')
    expect((await month.boundingBox())!.y).toBeLessThan(yearBox.y)
    expect(cashFlow.y).toBeGreaterThanOrEqual(yearBox.y + yearBox.height)
    expect(cashFlow.y).toBeLessThan(income.y)
    if (isMobile(testInfo)) {
      // One column in reading order: "Da incassare" first.
      expect(unpaid.y).toBeLessThan(income.y)
      expect(income.y).toBeLessThan(expenses.y)
      expect((await year.boundingBox())!.y).toBeLessThan(unpaid.y)
      expect((await box(page, 'overview-period')).y).toBeLessThan(unpaid.y)
    } else {
      // 12-column grid: Incassi | Spese side by side, "Da incassare" in the right column.
      expect(Math.abs(income.y - expenses.y)).toBeLessThan(2)
      const incomeAmount = await page.getByTestId('overview-income-month').locator('dd').boundingBox()
      const expensesAmount = await page.getByTestId('overview-expenses-month').locator('dd').boundingBox()
      expect(Math.abs(incomeAmount!.y - expensesAmount!.y)).toBeLessThan(1)
      expect(Math.abs(income.height - expenses.height)).toBeLessThan(1)
      expect(expenses.x).toBeGreaterThan(income.x + income.width - 1)
      expect(unpaid.x).toBeGreaterThan(expenses.x + expenses.width - 1)
    }
    // The conversions table is not on the page: the header calculator opens it.
    await expect(page.getByTestId('overview-conversions')).toHaveCount(0)
    await expect(page.getByTestId('conversions-toggle')).toBeVisible()
    await expectNoA11yViolations(page)
  })

  test('Oggi opens the upcoming session directly with privacy enabled', async ({ page }) => {
    await page.route('https://api.open-meteo.com/v1/forecast?**', route => route.fulfill({ json: {
      daily_units: { temperature_2m_mean: '°C' },
      daily: { time: [new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date())], temperature_2m_mean: [18], weather_code: [0] },
    } }))
    await login(page)
    await setHidden(page, true)
    const navigation = page.getByRole('navigation', { name: 'Navigazione principale', exact: true })
    const todayLink = navigation.getByRole('link', { name: 'Oggi', exact: true })
    await todayLink.click()
    await expect(todayLink).toHaveAttribute('aria-current', 'page')
    await expect(navigation.getByRole('link', { name: 'Panoramica' })).not.toHaveAttribute('aria-current', 'page')
    const next = page.getByRole('region', { name: 'Prossima seduta' })
    await expect(next).toContainText('Martina Rossi')
    await expect(next).toBeVisible()
    expect((await next.boundingBox())!.height).toBeLessThan(88)
    const attention = page.getByRole('region', { name: 'Da sistemare' })
    await expect(attention).toContainText('Andrea Bruno')
    const weather = page.getByRole('button', { name: /Bari: media prevista 18 °C/ })
    await expect(weather).toBeVisible()
    const title = await page.getByRole('heading', { name: 'Oggi', exact: true }).boundingBox()
    const badge = await weather.boundingBox()
    expect(badge!.x).toBeGreaterThan(title!.x + title!.width)
    expect(Math.abs((badge!.y + badge!.height / 2) - (title!.y + title!.height / 2))).toBeLessThan(2)
    await expect(page.getByText('Open-Meteo', { exact: true })).toHaveCount(0)
    expect(await amountLeaks(page)).toEqual([])
    await expectNoA11yViolations(page)
    const previous = attention.getByRole('listitem').filter({ hasText: /10:30.*Lorenzo Ricci/ })
    await expect(previous).toHaveCount(0)
    await attention.getByRole('button', { name: /Mostra altro/ }).click()
    const totalIssues = await attention.getByRole('listitem').count()
    await expect(todayLink).toHaveAccessibleDescription(`${totalIssues} lezioni da sistemare`)
    await expect(todayLink).toContainText(String(totalIssues))
    const actionBoxes = await previous.getByRole('button').evaluateAll(buttons =>
      buttons.map(button => button.getBoundingClientRect().top),
    )
    expect(new Set(actionBoxes).size).toBe(1)
    expect((await previous.boundingBox())!.height).toBeLessThan(110)
    await previous.getByRole('button', { name: 'Annullata' }).click()
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(previous).toHaveCount(0)
    await page.reload()
    await expect(todayLink).toContainText(String(totalIssues - 1))
    await expect(attention).toContainText('Andrea Bruno')
    const more = attention.getByRole('button', { name: /Mostra altro/ })
    if (await more.isVisible()) await more.click()
    await expect(previous).toHaveCount(0)
    await next.getByRole('link', { name: 'Apri seduta' }).click()
    await expect(page.getByRole('dialog')).toContainText('Martina Rossi')
  })

  test('books a follow-up from today through a weekday and a free time', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-08T17:20:00+01:00'))
    await login(page)
    await page.getByRole('navigation', { name: 'Navigazione principale' }).getByRole('link', { name: 'Oggi', exact: true }).click()
    const people = page.getByRole('region', { name: 'Prossimo appuntamento per' })
    const nextCard = await page.getByRole('region', { name: 'Prossima seduta' }).boundingBox()
    const bookingCard = await people.boundingBox()
    expect(nextCard!.height).toBeLessThan(88)
    const gap = bookingCard!.y - nextCard!.y - nextCard!.height
    expect(gap).toBeGreaterThanOrEqual(0)
    expect(gap).toBeLessThan(16)
    await expect(people.getByRole('button', { name: 'Lorenzo Ricci' })).toBeVisible()
    await expect(people.getByRole('button', { name: 'Martina Rossi' })).toHaveCount(0)
    await expect(people.getByRole('button', { name: 'Elena De Luca' })).toHaveCount(0)
    await people.getByRole('button', { name: 'Lorenzo Ricci' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: /^\d+ / })).toHaveText([
      '10 giovedì', '11 venerdì', '14 lunedì', '15 martedì', '16 mercoledì',
    ])
    await dialog.getByRole('button', { name: '10 giovedì' }).click()
    await expect(dialog.getByRole('link', { name: '07:00' })).toBeVisible()
    await expect(dialog.getByRole('link', { name: '17:30' })).toHaveCount(0)
    await expect(dialog.getByRole('link', { name: '18:00' })).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Cambia giorno' }).click()
    await dialog.getByRole('button', { name: '11 venerdì' }).click()
    const time = dialog.getByRole('link', { name: /^\d\d:\d\d$/ }).first()
    await expect(time).toBeVisible()
    const hour = await time.innerText()
    await time.click()
    await expect(dialog.getByTestId('client-combobox-selected')).toContainText('Lorenzo Ricci')
    await expect(dialog.getByLabel('Data', { exact: true })).toHaveValue('2026-12-11')
    await expect(dialog.getByLabel('Ora di inizio', { exact: true })).toHaveValue(hour)
    await expect(dialog.getByRole('combobox', { name: 'Servizio', exact: true })).toContainText('Personal training')
    await expect(dialog.getByTestId('save-planned')).toBeEnabled()
  })

  test('page entry follows navigation and respects reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.addInitScript(() => {
      const animate: unknown = Reflect.get(Element.prototype, 'animate')
      if (typeof animate !== 'function') throw new Error('Element.animate is unavailable')
      Element.prototype.animate = function (...args) {
        const animation: unknown = Reflect.apply(animate, this, args)
        if (!(animation instanceof Animation)) throw new Error('Element.animate returned no animation')
        if (this instanceof HTMLElement && this.tagName === 'MAIN')
          this.dataset.testEntries = String(Number(this.dataset.testEntries ?? 0) + 1)
        return animation
      }
    })
    await login(page)
    const main = page.locator('#main')
    await expect(main).toHaveAttribute('data-test-entries', /\d+/)
    const before = Number(await main.getAttribute('data-test-entries'))
    const agenda = page.locator('a[href="/agenda"]:visible').first()
    await agenda.click()
    await expect(main).toHaveAttribute('data-test-entries', String(before + 1))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goBack()
    await expect(page.getByTestId('overview-period')).toBeVisible()
    await expect(main).toHaveAttribute('data-test-entries', String(before + 1))
  })

  test('screenshots and privacy mode: visible, then hidden with no amount left', async ({
    page,
  }, testInfo) => {
    await login(page)
    await expect(page.getByTestId('overview-income')).toBeVisible()
    await setHidden(page, false)
    expect((await amountLeaks(page)).length).toBeGreaterThan(0)
    await shot(page, testInfo, 'overview-visible')
    await expectNoA11yViolations(page)

    await setHidden(page, true)
    await expect(
      page.getByTestId('overview-income').getByTestId('amount-mask').first(),
    ).toBeVisible()
    expect(await amountLeaks(page)).toEqual([])
    // The conversions table (header calculator) stays readable: hypothetical amounts only.
    await page.getByTestId('conversions-toggle').click()
    await expect(page.getByTestId('conversion-row').first()).toBeVisible()
    await page.getByLabel('Altro importo (€)').fill('600')
    await expect(page.getByTestId('conversion-custom-white')).toContainText('442,26')
    await expect(page.getByTestId('overview-conversions').getByTestId('amount-mask')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('overview-conversions')).toBeHidden()
    expect(await amountLeaks(page)).toEqual([])
    // An explanation opened while hidden masks its amounts as well.
    await page.getByTestId('overview-net-month-info').click()
    const tip = openTip(page)
    await expect(tip).toBeVisible()
    await expect(tip.getByTestId('amount-mask').first()).toBeVisible()
    expect(await amountLeaks(page)).toEqual([])
    await page.keyboard.press('Escape')
    await expect(tip).toBeHidden()
    await shot(page, testInfo, 'overview-hidden')
    await expectNoA11yViolations(page)
    await setHidden(page, false)
    if (SHOTS) testInfo.annotations.push({ type: 'screenshots', description: SHOTS })
  })

  test('360px phone: no horizontal overflow, even with the conversions open', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobile(testInfo), 'narrow phone layout')
    await page.setViewportSize({ width: 360, height: 740 })
    await login(page)
    await expect(page.getByTestId('overview-unpaid')).toBeVisible()
    await page.getByTestId('conversions-toggle').click()
    await expect(page.getByTestId('conversion-row').first()).toBeVisible()
    expect(await page.evaluate(() => window.innerWidth)).toBe(360)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  })

  test('explanations open by tap on phones and by hover/focus on desktop', async ({
    page,
  }, testInfo) => {
    await login(page)
    await page.getByTestId('conversions-toggle').click()
    const trigger = page.getByTestId('conversion-white-info')
    await expect(trigger).toBeVisible()
    const tip = openTip(page)
    if (isMobile(testInfo)) {
      await trigger.tap()
      await expect(tip).toBeVisible()
      await expect(tip).toContainText('Lordo × 4%')
      await expectNoA11yViolations(page)
      // A tap outside closes it.
      await page.getByRole('heading', { name: 'Panoramica', level: 1 }).tap()
      await expect(tip).toBeHidden()
    } else {
      await trigger.hover()
      await expect(tip).toBeVisible()
      await expect(tip).toContainText('26,07%')
      await page.mouse.move(0, 0)
      await expect(tip).toBeHidden()
      await trigger.focus()
      await page.keyboard.press('Tab')
      await page.keyboard.press('Shift+Tab')
      await expect(tip).toBeVisible()
      await expectNoA11yViolations(page)
      await page.keyboard.press('Escape')
      await expect(tip).toBeHidden()
      await expect(trigger).toBeFocused()
    }
  })

  test('the month stepper changes the period and keeps it in the URL', async ({ page }) => {
    await login(page)
    const label = page.getByTestId('period-label')
    const current = await label.textContent()
    await page.getByRole('button', { name: 'Mese precedente' }).click()
    await expect(page).toHaveURL(/\/panoramica\?mese=-1$/)
    await expect(label).not.toHaveText(current ?? '')
    await page.reload()
    await expect(page.getByTestId('period-label')).not.toHaveText(current ?? '')
    await page.getByTestId('period-today').click()
    await expect(page).toHaveURL(/\/panoramica$/)
    await expect(page.getByTestId('period-label')).toHaveText(current ?? '')
  })

  test('settles every unpaid lesson without leaking the amount while hidden', async ({ page }) => {
    await login(page)
    const rows = page.getByTestId('overview-unpaid').getByTestId('overview-unpaid-row')
    await expect(rows.first()).toBeVisible()
    const first = rows.filter({ has: page.getByTestId('overview-settle') }).first()
    const client = await first.getByRole('link').first().getAttribute('href')
    await setHidden(page, true)
    await first.getByRole('button', { name: /^Dettagli/ }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByTestId('settle-lesson').first()).toBeVisible()
    await expect(dialog.getByTestId('settle-confirm')).toHaveAccessibleName(
      /Conferma incasso Importo nascosto/,
    )
    expect(await amountLeaks(page)).toEqual([])
    await expectNoA11yViolations(page)
    await dialog.getByTestId('settle-confirm').click()
    await expect(dialog).toBeHidden()
    await expect(
      rows.filter({ has: page.locator(`a[href="${client}"]`) }).getByTestId('overview-settle'),
    ).toHaveCount(0)
  })

  test('monthly comparison respects privacy and creation shortcuts are absent', async ({
    page,
  }) => {
    await login(page)
    await expect(page.getByRole('heading', { name: 'Pacchetti attivi' })).toBeVisible()
    await expect(
      page.getByRole('link', { name: /^Nuovo (appuntamento|cliente|pacchetto)$/ }),
    ).toHaveCount(0)
    const bar = page.getByTestId('month-composition')
    await setHidden(page, false)
    await expect(bar).toBeVisible()
    const figure = page.getByRole('figure', { name: 'Il mese in cifre' })
    await expect(figure.getByText(/^Netto\b/)).toHaveCount(1)
    await page
      .getByRole('figure', { name: 'Il mese in cifre' })
      .getByRole('button', { name: /^Spese .+/ })
      .click()
    await expect(page.getByText(/I costi dell’attività del mese/)).toHaveCount(0)
    await figure.getByRole('button', { name: 'Informazioni: Il mese in cifre' }).click()
    await expect(openTip(page)).toContainText('I costi dell’attività del mese')
    await page.keyboard.press('Escape')
    await setHidden(page, true)
    await expect(bar).toHaveCount(0)
  })

  test('monthly figures count toward the exact amount without delaying accessible values', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await login(page)
    await setHidden(page, true)
    const now = await page.evaluate(() => Date.now())
    await page.clock.install({ time: now })
    await page.clock.pauseAt(now + 1000)
    const toggle = page.locator('[data-testid="privacy-toggle"]:visible')
    await toggle.evaluate((button) => (button as HTMLElement).click())
    const figure = page.getByRole('figure', { name: 'Il mese in cifre' })
    const counter = figure.locator('.inline-grid').first()
    const final = await counter.locator('.opacity-0').innerText()
    const visible = counter.locator('[aria-hidden=true]')
    const start = await visible.innerText()
    await page.clock.runFor(96)
    const halfway = await visible.innerText()
    expect(halfway).not.toBe(start)
    expect(halfway).not.toBe(final)
    const bar = page.getByTestId('month-composition')
    await expect(bar).toHaveCSS('animation-duration', '0.2s')
    await page.clock.runFor(120)
    await expect(counter).toHaveCount(0)
    await expect(figure.getByText(final, { exact: true }).first()).toBeVisible()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(bar).toHaveCSS('animation-name', 'none')
  })
})
