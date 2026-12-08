import type { Locator, Page } from '@playwright/test'
import { expect, expectNoA11yViolations, expectOptions, expectSelectValue, isMobile, login, pickOption, shot, test } from './fixtures'

/** Seed ids (src/mocks/seed.ts `seedIds`). */
const ids = {
  martinaToday: '5e550000-0000-4000-8000-000000000010',
  lorenzoProvisional: '5e550000-0000-4000-8000-000000000011',
  groupToday: '5e550000-0000-4000-8000-000000000013',
  chiaraPlanned: '5e550000-0000-4000-8000-000000000014',
  martina: 'c1e00000-0000-4000-8000-000000000001',
  chiara: 'c1e00000-0000-4000-8000-000000000005',
  martinaPackage: '9ac00000-0000-4000-8000-000000000002',
  personal: '5e7a1c10-0000-4000-8000-000000000001',
  pilates: '5e7a1c10-0000-4000-8000-000000000002',
}

/** `YYYY-MM-DD` in the browser time zone: today + `days`, or a weekday (1 = Monday) of this week. */
async function localDay(page: Page, spec: { days?: number; weekday?: number }): Promise<string> {
  return page.evaluate(({ days, weekday }) => {
    const now = new Date()
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    if (weekday !== undefined)
      base.setDate(base.getDate() - ((base.getDay() + 6) % 7) + weekday - 1)
    if (days !== undefined) base.setDate(base.getDate() + days)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${String(base.getFullYear())}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}`
  }, spec)
}

/** Mobile session card or desktop grid block of a session. */
function session(page: Page, mobile: boolean, id: string): Locator {
  return page.locator(
    `[data-testid="${mobile ? 'session-card' : 'session-block'}"][data-session-id="${id}"]`,
  )
}

async function balanceText(page: Page, clientId: string): Promise<string> {
  await page.goto(`/clienti/${clientId}`)
  const balance = page.getByTestId('client-balance')
  await expect(balance).toBeVisible()
  return (await balance.innerText()).replace(/\s+/g, ' ')
}

/** Completes from the card (phone) or the grid context menu (desktop). */
async function complete(page: Page, mobile: boolean, id: string) {
  const target = session(page, mobile, id)
  if (mobile) {
    await target.getByRole('button', { name: 'Segna come completata' }).click()
  } else {
    await target.click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Completa' }).click()
  }
  await expect(target).toHaveAttribute('data-status', 'COMPLETED')
}

test.describe('agenda', () => {
  test('plans several lessons directly in the calendar', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo)
    const first = '2031-04-07T09:00'
    const second = '2031-04-08T11:30'
    await login(page, `/agenda?appuntamento=new&inizio=${first}`)
    const editor = page.getByRole('dialog', { name: 'Nuovo appuntamento' })
    const startBatch = editor.getByRole('button', { name: 'Pianifica più sessioni' })
    await editor.getByRole('combobox', { name: 'Cliente' }).fill('andrea')
    await page.getByRole('option', { name: /Andrea Bruno/ }).click()
    await expect(editor.getByRole('button', { name: 'Aggiungi partecipante' }).locator(
      'xpath=following-sibling::*[1]',
    )).toHaveText('Pianifica più sessioni')
    if (mobile) {
      const pairs = [
        [editor.getByText('Tariffa', { exact: true }), editor.getByText('Prezzo concordato (€)', { exact: true })],
        [editor.getByText('Modalità di pagamento', { exact: true }), editor.getByText('Contabilità', { exact: true })],
      ] as const
      for (const [left, right] of pairs) {
        await expect(left).toBeVisible()
        await expect(right).toBeVisible()
        const leftBox = await left.boundingBox()
        const rightBox = await right.boundingBox()
        expect(leftBox!.x).toBeLessThan(rightBox!.x)
        expect(leftBox!.y).toBe(rightBox!.y)
      }
    }
    await startBatch.click()
    await expect(page.getByRole('button', { name: `Orario ${first}`, pressed: true })).toBeVisible()
    const emptySlot = page.getByRole('button', { name: `Orario ${second}` })
    await expect(emptySlot).toHaveText('11:30')
    await expect(emptySlot).toHaveCSS('height', '30px')
    if (mobile) {
      const grid = page.getByTestId('week-grid')
      const headers = grid.getByTestId('grid-day-header')
      await expect(headers).toHaveCount(15)
      const gridBox = await grid.boundingBox()
      const fourthBox = await grid.locator('[data-testid="grid-day-header"][data-date="2031-04-10"]').boundingBox()
      expect(fourthBox!.x + fourthBox!.width).toBeLessThanOrEqual(gridBox!.x + gridBox!.width + 1)
      const monday = grid.locator('[data-testid="grid-day-header"][data-date="2031-04-14"]')
      await expect(monday).toHaveAttribute('data-date', '2031-04-14')
      await expect(monday).toContainText('Fine settimana nascosto')
      await expect(monday).toHaveCSS('border-left-width', '2px')
      await expect(monday).toHaveClass(/border-l-destructive/)
      await expect(grid.locator('[data-testid="grid-day"][data-date="2031-04-14"]')).toHaveClass(/border-l-destructive/)
      const nextWeek = page.getByRole('button', { name: 'Orario 2031-04-14T11:30' })
      await nextWeek.click()
      await expect(nextWeek).toHaveAttribute('aria-pressed', 'true')
      await nextWeek.click()
      await expect(page.getByText('1 lezione pianificata')).toBeVisible()
      await expect(page.getByTestId('batch-planner')).toContainText('Orari delle lezioni selezionate')
      const late = page.getByRole('button', { name: 'Orario 2031-04-07T21:00' })
      const scroller = page.getByTestId('week-grid-scroll')
      await scroller.evaluate((element) => { element.scrollTo(0, 0) })
      await scroller.scrollIntoViewIfNeeded()
      const gridStart = await scroller.boundingBox()
      const touch = await page.context().newCDPSession(page)
      await touch.send('Input.synthesizeScrollGesture', {
        x: gridStart!.x + gridStart!.width * 0.8,
        y: Math.min(gridStart!.y + gridStart!.height * 0.75, page.viewportSize()!.height - 150),
        xDistance: -160,
        yDistance: -250,
        speed: 1200,
        gestureSourceType: 'touch',
      })
      await expect.poll(() => scroller.evaluate((element) => element.scrollLeft)).toBeGreaterThan(10)
      await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(10)
      await expect(page.getByText('1 lezione pianificata')).toBeVisible()
      const dayHeader = grid.locator('[data-testid="grid-day-header"][data-date="2031-04-08"]')
      const dayColumn = grid.locator('[data-testid="grid-day"][data-date="2031-04-08"]')
      const headerBox = await dayHeader.boundingBox()
      const columnBox = await dayColumn.boundingBox()
      expect(Math.abs(headerBox!.x - columnBox!.x)).toBeLessThan(2)
      await late.scrollIntoViewIfNeeded()
      await scroller.evaluate((element) => { element.scrollTo(element.scrollLeft, element.scrollHeight) })
      for (let i = 0; i < 2; i++) {
        await touch.send('Input.synthesizeScrollGesture', {
          x: gridStart!.x + gridStart!.width / 2,
          y: page.viewportSize()!.height - 150,
          yDistance: -350,
          speed: 1200,
          gestureSourceType: 'touch',
        })
      }
      await touch.detach()
      const lateBox = await late.boundingBox()
      const tabBarBox = await page.getByTestId('bottom-tab-bar').boundingBox()
      const actionsBox = await page.getByTestId('batch-actions').boundingBox()
      expect(lateBox!.y + lateBox!.height).toBeLessThanOrEqual(actionsBox!.y)
      expect(actionsBox!.y + actionsBox!.height).toBeLessThanOrEqual(tabBarBox!.y + 1)
      await expect(page.getByTestId('batch-planner')).toBeInViewport()
      await expect(page.getByRole('list', { name: 'Orari delle lezioni selezionate' })).toBeInViewport()
      await page.touchscreen.tap(lateBox!.x + lateBox!.width / 2, lateBox!.y + lateBox!.height / 2)
      await expect(late).toHaveAttribute('aria-pressed', 'true')
      await page.touchscreen.tap(lateBox!.x + lateBox!.width / 2, lateBox!.y + lateBox!.height / 2)
      await expect(page.getByText('1 lezione pianificata')).toBeVisible()
    }
    await page.getByRole('button', { name: `Orario ${second}` }).click()
    await page.getByRole('button', { name: 'Orario 2031-04-09T10:00' }).click()
    await page.getByRole('button', { name: 'Orario 2031-04-10T10:00' }).click()
    await page.getByRole('button', { name: 'Orario 2031-04-11T10:00' }).click()
    await expect(page.getByText('5 lezioni pianificate')).toBeVisible()
    const selected = page.getByRole('list', { name: 'Orari delle lezioni selezionate' })
    const lessons = selected.getByRole('listitem')
    await expect(lessons).toHaveText([
      /lun.*7\s*09:00/i,
      /mar.*8\s*11:30/i,
      /mer.*9\s*10:00/i,
      /gio.*10\s*10:00/i,
      /ven.*11\s*10:00/i,
    ])
    expect(await selected.evaluate((list) => list.scrollHeight === list.clientHeight)).toBe(true)
    const boxes = await Promise.all([0, 1, 2].map((index) => lessons.nth(index).boundingBox()))
    expect(boxes[1]!.x).toBeGreaterThan(boxes[0]!.x)
    expect(boxes[1]!.y).toBe(boxes[0]!.y)
    expect(boxes[2]!.x).toBe(boxes[0]!.x)
    expect(boxes[2]!.y).toBeGreaterThan(boxes[0]!.y)
    if (mobile) {
      await page.evaluate(() => window.scrollBy(0, 150))
      await expect(selected).toBeInViewport()
      const selectedBox = await page.getByTestId('batch-planner').boundingBox()
      const dayHeaderBox = await page.getByTestId('batch-grid-header').boundingBox()
      expect(dayHeaderBox!.y).toBeGreaterThanOrEqual(selectedBox!.y + selectedBox!.height - 1)
      await expect(page.getByTestId('batch-grid-header')).toBeInViewport()
      expect(await lessons.nth(1).evaluate((item) => {
        const box = item.getBoundingClientRect()
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return item.contains(top)
      })).toBe(true)
      expect(await page.getByTestId('page-header').evaluate((header) => {
        const box = header.getBoundingClientRect()
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return header.contains(top)
      })).toBe(true)
    }
    await selected.getByRole('button', { name: /Rimuovi Venerdì 11 aprile alle 10:00/ }).click()
    await selected.getByRole('button', { name: /Rimuovi Giovedì 10 aprile alle 10:00/ }).click()
    await selected.getByRole('button', { name: /Rimuovi Mercoledì 9 aprile alle 10:00/ }).click()
    await expect(page.getByText('2 lezioni pianificate')).toBeVisible()
    await selected.getByRole('button', { name: /Rimuovi Martedì 8 aprile alle 11:30/ }).click()
    await expect(page.getByText('1 lezione pianificata')).toBeVisible()
    await page.getByRole('button', { name: `Orario ${second}` }).click()
    await expect(page.getByRole('button', { name: 'Scarta', exact: true })).toBeInViewport()
    await page.getByRole('button', { name: 'Conferma', exact: true }).click()
    const review = page.getByRole('dialog', { name: 'Rivedi le lezioni' })
    await expect(review.getByLabel('Lezione 2', { exact: true })).toHaveValue(second)
    await review.getByRole('button', { name: 'Scarta', exact: true }).click()
    const discard = page.getByRole('alertdialog', { name: 'Scartare la pianificazione?' })
    await expect(discard).toBeVisible()
    await discard.getByRole('button', { name: 'Annulla' }).click()
    await expect(page.getByText('2 lezioni pianificate')).toBeVisible()
    await page.getByRole('button', { name: 'Conferma', exact: true }).click()
    await review.getByRole('button', { name: 'Conferma', exact: true }).click()
    await expect(page.getByText('2 lezioni programmate', { exact: true })).toBeVisible()
    await expect(page.getByTestId(mobile ? 'session-card' : 'session-block').filter({
      hasText: 'Andrea Bruno',
    })).toHaveCount(mobile ? 1 : 2)
  })

  test('batch grid shows surnames and respects the weekend preference', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo)
    await login(page, '/impostazioni')
    if (mobile) {
      const weekends = page.getByRole('switch', { name: 'Mostra sabato e domenica' })
      if (!(await weekends.isChecked())) await weekends.click()
      await expect(weekends).toBeChecked()
    }
    const today = await localDay(page, { days: 0 })
    await page.goto(`/agenda?appuntamento=new&inizio=${today}T07:00`)
    const editor = page.getByRole('dialog', { name: 'Nuovo appuntamento' })
    await editor.getByRole('combobox', { name: 'Cliente' }).fill('andrea')
    await page.getByRole('option', { name: /Andrea Bruno/ }).click()
    await editor.getByRole('button', { name: 'Pianifica più sessioni' }).click()
    const grid = page.getByTestId('week-grid')
    const todayColumn = grid.locator(`[data-testid="grid-day"][data-date="${today}"]`)
    await expect(todayColumn.getByTestId('batch-busy').filter({ hasText: 'Rossi' })).toHaveText('Rossi')
    await expect(todayColumn.getByTestId('batch-busy').filter({ hasText: 'De Luca' })).toHaveText('De Luca, Esposito, Conti')
    await expect(page.getByRole('button', { name: `Orario ${today}T09:00` })).toBeDisabled()
    if (mobile) {
      await expect(grid.getByTestId('grid-day-header')).toHaveCount(15)
      await expect(grid.getByTestId('grid-day-header').filter({ hasText: 'Fine settimana nascosto' })).toHaveCount(0)
      expect(await grid.getByTestId('grid-day-header').filter({ hasText: 'Sab' }).count()).toBeGreaterThanOrEqual(2)
      expect(await grid.getByTestId('grid-day-header').filter({ hasText: 'Dom' }).count()).toBeGreaterThanOrEqual(2)
    }
    const nextMonday = await localDay(page, { weekday: 1, days: 7 })
    if (await grid.locator(`[data-testid="grid-day"][data-date="${nextMonday}"]`).count() === 0) {
      const scroller = page.getByTestId('week-grid-scroll')
      await scroller.evaluate((element) => { element.scrollLeft = element.scrollWidth })
    }
    const nextWeekColumn = grid.locator(`[data-testid="grid-day"][data-date="${nextMonday}"]`)
    await expect(nextWeekColumn.getByTestId('batch-busy').filter({ hasText: 'Gallo' })).toHaveText('Gallo')
    await expect(page.getByRole('button', { name: `Orario ${nextMonday}T09:00` })).toBeDisabled()
  })

  test('batch calendar scrolls continuously in both directions across years', async ({ page }) => {
    const first = '2031-12-29T09:00'
    await login(page, `/agenda?appuntamento=new&inizio=${first}`)
    const editor = page.getByRole('dialog', { name: 'Nuovo appuntamento' })
    await editor.getByRole('combobox', { name: 'Cliente' }).fill('andrea')
    await page.getByRole('option', { name: /Andrea Bruno/ }).click()
    await editor.getByRole('button', { name: 'Pianifica più sessioni' }).click()
    await expect(page.getByRole('button', { name: 'Periodo successivo' })).toHaveCount(0)
    const grid = page.getByTestId('week-grid')
    const scroller = page.getByTestId('week-grid-scroll')
    const columns = grid.locator('[data-testid="grid-day"]')
    const initialDay = await columns.first().getAttribute('data-date')
    await expect(grid.getByTestId('grid-day-header').filter({ hasText: /gen.*32/i }).first()).toBeAttached()

    let selectedDay = ''
    for (const [index, direction] of [1, 1, 1, 1, -1, -1, -1, -1].entries()) {
      const previous = await columns.first().getAttribute('data-date')
      const anchor = await columns.nth(direction === 1 ? 5 : 0).getAttribute('data-date')
      const before = await scroller.evaluate((element, { direction, anchor }) => {
        element.scrollLeft = direction === 1 ? element.scrollWidth : 0
        return element.querySelector<HTMLElement>(`[data-testid="grid-day"][data-date="${anchor}"]`)!.getBoundingClientRect().left
      }, { direction, anchor })
      await expect.poll(() => columns.first().getAttribute('data-date')).not.toBe(previous)
      const after = await grid.locator(`[data-testid="grid-day"][data-date="${anchor}"]`).evaluate(
        (element) => element.getBoundingClientRect().left,
      )
      expect(Math.abs(after - before)).toBeLessThan(2)
      if (index === 3) {
        selectedDay = (await columns.nth(7).getAttribute('data-date'))!
        const slot = page.getByRole('button', { name: `Orario ${selectedDay}T11:30` })
        await expect(slot).toBeEnabled()
        await slot.click()
      }
      await expect(page.getByText(index < 3 ? '1 lezione pianificata' : '2 lezioni pianificate')).toBeVisible()
    }
    await expect(columns.first()).toHaveAttribute('data-date', initialDay!)
    await expect(page.getByRole('button', { name: `Orario ${first}`, pressed: true })).toBeAttached()
    await expect(page.getByRole('list', { name: 'Orari delle lezioni selezionate' }).locator(`time[datetime^="${selectedDay}"]`)).toHaveCount(1)
  })

  test('day / week grid: seed sessions, course occurrence, unavailability; screenshots and axe', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo)
    await login(page, '/agenda')
    await expect(page.getByRole('heading', { level: 1, name: 'Agenda' })).toBeVisible()
    if (!mobile) {
      await expect(
        page.getByTestId('sidebar').getByRole('link', { name: 'Agenda' }),
      ).toHaveAttribute('aria-current', 'page')
    }
    const martina = session(page, mobile, ids.martinaToday)
    await expect(martina).toContainText('Martina Rossi')
    await expect(session(page, mobile, ids.groupToday)).toContainText('Elena De Luca')

    if (mobile) {
      await expect(page.getByTestId('day-view')).toBeVisible()
      await expect(page.getByTestId('week-strip')).toBeVisible()
      await expect(page.getByTestId('period-totals')).toBeAttached()
      expect(
        await martina.evaluate((card) =>
          Boolean(
            card.compareDocumentPosition(document.querySelector('[data-testid="period-totals"]')!) &
            Node.DOCUMENT_POSITION_FOLLOWING,
          ),
        ),
      ).toBe(true)
      await shot(page, testInfo, 'agenda-day')
      await expectNoA11yViolations(page)
      // Tuesday: the "Pilates di gruppo" occurrence; Wednesday: "Visita medica".
      await page.getByTestId('strip-day').nth(1).click()
      await expect(
        page.getByTestId('session-card').filter({ hasText: 'Pilates di gruppo' }),
      ).toBeVisible()
      await page.getByTestId('strip-day').nth(2).click()
      await expect(page.getByTestId('unavailability-card')).toContainText('Visita medica')
    } else {
      const grid = page.getByTestId('week-grid')
      await expect(grid).toBeVisible()
      for (const weekday of ['Lun', 'Mar', 'Mer', 'Gio', 'Ven']) {
        await expect(page.getByTestId('grid-day-header').filter({ hasText: weekday })).toHaveCount(
          1,
        )
      }
      await expect(
        page.getByTestId('session-block').filter({ hasText: 'Pilates di gruppo' }),
      ).toHaveCount(1)
      await expect(page.getByTestId('unavailability-block')).toContainText('Visita medica')
      await expect(page.getByTestId('period-totals')).toContainText('Totale')
      await shot(page, testInfo, 'agenda-week')
      await expectNoA11yViolations(page)
    }
  })

  test('other views: week list / day grid and month; screenshots and axe', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo)
    await login(page, '/agenda')
    await expect(session(page, mobile, ids.martinaToday)).toBeVisible()
    const periods = page
    if (mobile) {
      await periods.getByRole('radio', { name: 'Settimana' }).click()
      await expect(page).toHaveURL(/vista=settimana/)
      await expect(page.getByTestId('week-list')).toBeVisible()
      await expect(page.getByTestId('week-day')).toHaveCount(7)
      await shot(page, testInfo, 'agenda-week')
      await expectNoA11yViolations(page)
    } else {
      await periods.getByRole('radio', { name: 'Giorno' }).click()
      await expect(page).toHaveURL(/vista=giorno/)
      await expect(page.getByTestId('grid-day-header')).toHaveCount(1)
      await expect(session(page, mobile, ids.martinaToday)).toBeVisible()
      await shot(page, testInfo, 'agenda-day')
      await expectNoA11yViolations(page)
    }
    await periods.getByRole('radio', { name: 'Mese' }).click()
    await expect(page.getByTestId('month-view')).toBeVisible()
    await shot(page, testInfo, 'agenda-month')
    await expectNoA11yViolations(page)
    // Tapping a day opens it in Giorno.
    const today = await localDay(page, { days: 0 })
    await page.locator(`[data-testid="month-day"][data-date="${today}"] button`).first().click()
    await expect(page).toHaveURL(
      new RegExp(`vista=giorno.*data=${today}|data=${today}.*vista=giorno`),
    )
    await expect(session(page, mobile, ids.martinaToday)).toBeVisible()
  })

  test('mobile: weekend preference and weekly navigation', async ({ page }, testInfo) => {
    test.skip(!isMobile(testInfo), 'mobile navigation only')
    await login(page, '/agenda?vista=giorno')
    await expect(page.getByTestId('strip-day')).toHaveCount(5)
    const strip = page.getByTestId('week-strip')
    const indicator = strip.locator('.agenda-day-indicator')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await strip.getByTestId('strip-day').nth(1).click()
    await expect(indicator).toHaveCSS('transition-property', 'transform')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const friday = strip.getByTestId('strip-day').nth(4)
    await friday.click()
    await expect(friday).toHaveAttribute('aria-pressed', 'true')
    await expect(indicator).toHaveCSS('transition-duration', '0s')
    await expect.poll(async () => Math.abs((await indicator.boundingBox())!.x - (await friday.boundingBox())!.x)).toBeLessThan(1)
    await page.getByRole('radio', { name: 'Settimana' }).click()
    await expect(page.getByTestId('week-strip')).toHaveCount(0)
    const title = await page.getByTestId('period-title').innerText()
    await page.getByRole('button', { name: 'Periodo successivo' }).click()
    await expect(page.getByTestId('period-title')).not.toHaveText(title)
    await page.goto('/impostazioni')
    const weekends = page.getByRole('switch', { name: 'Mostra sabato e domenica' })
    await expect(weekends).not.toBeChecked()
    await weekends.click()
    await expect(weekends).toBeChecked()
    await page.reload()
    await expect(weekends).toBeChecked()
    await page.goto('/agenda?vista=giorno')
    await expect(page.getByTestId('strip-day')).toHaveCount(7)
  })

  test("complete Martina's package session: credits 5/10, balance unchanged", async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await login(page, `/clienti/${ids.martina}`)
    const before = await balanceText(page, ids.martina)
    await page.goto('/agenda')
    if (mobile) {
      await complete(page, mobile, ids.martinaToday)
      const feedback = session(page, mobile, ids.martinaToday).getByText('Completata · da 6 a 5 lezioni rimaste')
      await expect(feedback).toBeVisible()
      await expect(feedback).toHaveCSS('animation-name', 'none')
    } else {
      // Desktop: through the detail sheet and the Swift confirmation.
      await session(page, mobile, ids.martinaToday).click()
      const sheet = page.getByRole('dialog', { name: 'Personal training' })
      await sheet.getByRole('button', { name: 'Segna come completata' }).click()
      const confirm = page.getByRole('alertdialog', {
        name: 'Confermi che la lezione è stata svolta?',
      })
      await confirm.getByRole('button', { name: 'Completa lezione' }).click()
      await expect(sheet.getByTestId('session-status')).toHaveText('Completata')
      await expect(
        sheet.getByText('Lezione completata: orario, partecipanti e addebiti sono bloccati.'),
      ).toBeVisible()
    }
    await page.goto('/pacchetti')
    await expect(
      page.getByTestId('package-row').filter({ hasText: 'Martina Rossi' }),
    ).toContainText('5 lezioni rimaste su 10')
    expect(await balanceText(page, ids.martina)).toBe(before)
  })

  for (const view of ['giorno', 'settimana'] as const) {
    test(`desktop ${view}: complete a package session and cancel a session from the grid`, async ({ page }, testInfo) => {
      test.skip(isMobile(testInfo), 'desktop grid only')
      await login(page, `/agenda?vista=${view}`)
      const packageSession = session(page, false, ids.martinaToday)
      await expect(packageSession).toContainText('Martina Rossi')
      await packageSession.getByRole('button', { name: 'Segna come completata' }).click()
      await expect(packageSession).toHaveAttribute('data-status', 'COMPLETED')

      const group = session(page, false, ids.groupToday)
      await group.getByRole('button', { name: 'Annulla appuntamento' }).click()
      const confirm = page.getByRole('alertdialog', { name: "Annullare l'appuntamento?" })
      await confirm.getByRole('button', { name: 'Annulla appuntamento' }).click()
      await expect(group).toHaveCount(0)
      await page.goto(`/agenda?vista=${view}&sessione=${ids.groupToday}`)
      await expect(page.getByRole('dialog', { name: 'Pilates' }).getByTestId('session-status'))
        .toHaveText('Annullata')
      await page.goto('/pacchetti')
      await expect(page.getByTestId('package-row').filter({ hasText: 'Martina Rossi' }))
        .toContainText('5 lezioni rimaste su 10')
    })
  }

  test('complete a single lesson: the client owes it', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo)
    await login(page, `/clienti/${ids.chiara}`)
    await expect(page.getByTestId('client-balance')).not.toContainText('Da saldare')
    const day = await localDay(page, { days: 2 })
    await page.goto(`/agenda?vista=giorno&data=${day}`)
    await complete(page, mobile, ids.chiaraPlanned)
    const after = await balanceText(page, ids.chiara)
    expect(after).toContain('Da saldare')
    expect(after).toMatch(/50,00\s€/)
  })

  test('confirm a provisional appointment and toggle paid', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo)
    await login(page, '/agenda?vista=giorno')
    const lorenzo = session(page, mobile, ids.lorenzoProvisional)
    await expect(lorenzo).toHaveAttribute('data-status', 'PROVISIONAL')
    if (mobile) {
      await lorenzo.getByRole('button', { name: 'Conferma appuntamento provvisorio' }).click()
      await expect(lorenzo).toHaveAttribute('data-status', 'PLANNED')
      const paid = session(page, mobile, ids.groupToday).getByRole('button', {
        name: 'Pagato: Elena De Luca',
      })
      await expect(paid).toHaveAttribute('aria-pressed', 'false')
      await paid.click()
      await expect(paid).toHaveAttribute('aria-pressed', 'true')
    } else {
      await lorenzo.click({ button: 'right' })
      await page.getByRole('menuitem', { name: 'Conferma' }).click()
      await expect(lorenzo).toHaveAttribute('data-status', 'PLANNED')
      await session(page, mobile, ids.groupToday).click()
      const sheet = page.getByRole('dialog', { name: 'Pilates' })
      const paid = sheet.getByRole('button', { name: 'Pagato: Elena De Luca' })
      await expect(paid).toHaveAttribute('aria-pressed', 'false')
      await paid.click()
      await expect(paid).toHaveAttribute('aria-pressed', 'true')
    }
  })

  test('payment chips: individual price, Pagato toggle, Nero/Bianco and named package coverage', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo)
    if (mobile) await page.setViewportSize({ width: 375, height: 812 })
    await login(page, '/agenda?vista=giorno')
    const group = session(page, mobile, ids.groupToday)
    const martina = session(page, mobile, ids.martinaToday)
    if (mobile) {
      await expect(group).toContainText(/15,00\s€/)
      const paid = group.getByRole('button', { name: 'Pagato: Elena De Luca' })
      await expect(paid).toHaveText('')
      await expect(paid).toHaveAttribute('aria-pressed', 'false')
      await expect(group.getByTestId('session-package')).toHaveCount(2)
      await expect(
        martina.getByRole('button', { name: /09:00 – 10:00.*Personal training/ }),
      ).toBeVisible()
      await expect(
        martina.getByTestId('session-package'),
      ).toContainText('6 lezioni rimaste su 10 · Pacchetto pagato')
      await page.setViewportSize({ width: 320, height: 812 })
      for (const [appointment, action] of [
        [martina, 'Segna come completata'],
        [session(page, mobile, ids.lorenzoProvisional), 'Conferma appuntamento provvisorio'],
      ] as const) {
        const primary = appointment.getByRole('button', { name: action })
        const cancel = appointment.getByRole('button', { name: 'Annulla appuntamento' })
        const [primaryBox, cancelBox, icon, cancelIcon, gripBox] = await Promise.all([
          primary.boundingBox(),
          cancel.boundingBox(),
          primary.locator('svg').boundingBox(),
          cancel.locator('svg').boundingBox(),
          appointment.getByTestId('mobile-drag-handle').boundingBox(),
        ])
        if (!primaryBox || !cancelBox || !icon || !cancelIcon || !gripBox)
          throw new Error('Missing card controls')
        expect(primaryBox.width).toBeGreaterThanOrEqual(44)
        expect(primaryBox.height).toBeGreaterThanOrEqual(44)
        expect(cancelBox).toMatchObject({
          y: primaryBox.y,
          x: primaryBox.x + primaryBox.width,
          width: primaryBox.width,
          height: primaryBox.height,
        })
        expect(cancelIcon).toMatchObject({ width: icon.width, height: icon.height })
        expect(gripBox.y).toBe(cancelBox.y)
        expect(gripBox.x).toBeGreaterThan(cancelBox.x + cancelBox.width)
      }
      await page.setViewportSize({ width: 375, height: 812 })
      await expect(martina.getByRole('button', { name: /^Pagato:/ })).toHaveCount(0)
      const accounting = group.getByTestId('accounting-dot')
      await expect(accounting).toHaveAttribute('data-black', 'true')
      await expect(accounting).toHaveAccessibleName('Contabilità: nero')
      await expect(group.getByRole('button', { name: /Contabilità/ })).toHaveCount(0)
      await expect(group.getByRole('listitem').filter({ hasText: 'Elena De Luca' })).toContainText(
        /15,00\s€/,
      )
      await expect(
        group.getByRole('listitem').filter({ hasText: 'Giulia Esposito' }),
      ).toContainText('A tempo')
      await shot(page, testInfo, 'agenda-card-icons')
      await expectNoA11yViolations(page)
      await group.screenshot({
        path: `${process.env.SCREENSHOT_DIR ?? 'test-results/screenshots'}/${testInfo.project.name}-session-card-icons.png`,
      })
      const privacy = page.locator('[data-testid="privacy-toggle"]:visible')
      await privacy.click()
      await expect(group).not.toContainText(/15,00\s€/)
      await group.getByTestId('amount-mask').click()
      await expect(group.getByTestId('amount-peek')).toContainText(/15,00\s€/)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await privacy.click()
      await paid.click()
      await expect(paid).toHaveAttribute('aria-pressed', 'true')
      await group.getByRole('button', { name: 'Annulla appuntamento' }).click()
      const safeguard = page.getByRole('alertdialog', { name: "Annullare l'appuntamento?" })
      await safeguard.getByRole('button', { name: 'Torna alla lezione' }).click()
      await expect(group).toHaveAttribute('data-status', 'PLANNED')
      await group.getByRole('button', { name: 'Annulla appuntamento' }).click()
      await safeguard.getByRole('button', { name: 'Annulla appuntamento' }).click()
      await expect(group).toHaveCount(0)
    } else {
      const card = session(page, mobile, ids.lorenzoProvisional)
      const lorenzo = card.getByTestId('block-payment')
      await expect(lorenzo).toContainText(/50,00\s€/)
      const paid = lorenzo.getByRole('button', { name: 'Pagato: Lorenzo Ricci' })
      await expect(paid).toHaveAttribute('aria-pressed', 'false')
      await expect(lorenzo.getByRole('img', { name: 'Contabilità: bianco' })).toBeVisible()
      const name = card.getByText('Lorenzo Ricci')
      await expect(name).toBeVisible()
      const [cardBox, nameBox, paymentBox] = await Promise.all([
        card.boundingBox(),
        name.boundingBox(),
        lorenzo.boundingBox(),
      ])
      if (!cardBox || !nameBox || !paymentBox) throw new Error('card not laid out')
      expect(nameBox.height).toBeGreaterThanOrEqual(14)
      expect(nameBox.x + nameBox.width).toBeLessThanOrEqual(paymentBox.x)
      expect(Math.abs(nameBox.y - paymentBox.y)).toBeLessThan(4)
      expect(paymentBox.y + paymentBox.height).toBeLessThanOrEqual(cardBox.y + cardBox.height)
      await paid.click()
      await expect(paid).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await paid.press('Space')
      await expect(paid).toHaveAttribute('aria-pressed', 'false')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await session(page, mobile, ids.groupToday).screenshot({
        path: `${process.env.SCREENSHOT_DIR ?? 'test-results/screenshots'}/${testInfo.project.name}-week-block.png`,
      })
      await group.click({ button: 'right' })
      await page.getByRole('menuitem', { name: 'Segna come pagato' }).click()
      await session(page, mobile, ids.lorenzoProvisional).click({ button: 'right' })
      await expect(page.getByRole('menuitem', { name: /Imposta/ })).toHaveCount(0)
      await page.keyboard.press('Escape')
      await martina.click({ button: 'right' })
      await expect(page.getByRole('menuitem', { name: 'Apri' })).toBeVisible()
      await expect(page.getByRole('menuitem', { name: /Segna come (non )?pagato/ })).toHaveCount(0)
      await page.keyboard.press('Escape')
      await group.click()
      const sheet = page.getByRole('dialog', { name: 'Pilates' })
      await expect(sheet.getByRole('button', { name: 'Pagato: Elena De Luca' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(sheet.getByTestId('session-package')).toHaveCount(2)
      await expect(sheet.getByRole('img', { name: 'Contabilità: nero' })).toBeVisible()
      await expect(sheet.getByRole('button', { name: /Contabilità/ })).toHaveCount(0)
      await shot(page, testInfo, 'agenda-detail-accounting')
      await expectNoA11yViolations(page)
    }
  })

  test('create and delete an unavailability; screenshot and axe', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo)
    await login(page, '/agenda?vista=giorno')
    await expect(session(page, mobile, ids.martinaToday)).toBeVisible()
    if (mobile) {
      await page.getByRole('button', { name: 'Altre azioni' }).click()
      await page.getByRole('menuitem', { name: 'Nuova indisponibilità' }).click()
    } else {
      await page.getByRole('button', { name: 'Nuova indisponibilità' }).click()
    }
    const editor = page.getByRole('dialog', { name: 'Nuova indisponibilità' })
    await expect(editor).toBeVisible()
    await editor.getByLabel('Motivo').fill('Corso di aggiornamento')
    await editor.getByRole('switch', { name: 'Tutto il giorno' }).click()
    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(editor).toBeHidden()
    const block = page
      .getByTestId(mobile ? 'unavailability-card' : 'unavailability-block')
      .filter({ hasText: 'Corso di aggiornamento' })
    await expect(block).toBeVisible()

    await block.click()
    const edit = page.getByRole('dialog', { name: 'Modifica indisponibilità' })
    await expect(edit.getByLabel('Motivo')).toHaveValue('Corso di aggiornamento')
    await shot(page, testInfo, 'agenda-unavailability')
    await expectNoA11yViolations(page)
    await edit.getByRole('button', { name: 'Elimina indisponibilità' }).click()
    const confirm = page.getByRole('alertdialog', { name: "Eliminare l'indisponibilità?" })
    await confirm.getByRole('button', { name: 'Elimina' }).click()
    await expect(edit).toBeHidden()
    await expect(page.getByText('Indisponibilità eliminata')).toBeVisible()
    await expect(block).toHaveCount(0)
  })

  test('new appointment from "+": package before service; manual override and re-selection; screenshot and axe', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo)
    await login(page, '/agenda')
    const monday = await localDay(page, { weekday: 8 })
    await page.goto(`/agenda?vista=giorno&data=${monday}`)
    if (mobile) {
      await page.getByRole('button', { name: 'Nuovo appuntamento alle 15:00' }).click()
    } else {
      await page.locator(`[data-testid="grid-slot"][data-start="${monday}T15:00"]`).click()
    }
    const editor = page.getByRole('dialog', { name: 'Nuovo appuntamento' })
    await expect(editor.getByText('Seleziona un cliente per continuare.')).toBeVisible()
    await editor.getByRole('combobox', { name: 'Cliente' }).fill('martina')
    await page.getByRole('option', { name: /Martina Rossi/ }).click()

    const service = editor.getByLabel('Servizio')
    const pkg = editor.getByLabel('Pacchetto in uso')
    await expectSelectValue(service, ids.personal)
    await expectSelectValue(pkg, ids.martinaPackage)
    expect((await pkg.boundingBox())!.y).toBeLessThan((await service.boundingBox())!.y)
    await expectOptions(pkg, ['No', /6 lezioni rimaste su 10 · 400,00\s€ · Pacchetto pagato/])
    await expect(editor.getByLabel('Data')).toHaveValue(monday)
    await expect(editor.getByLabel('Ora di inizio')).toHaveValue('15:00')
    await shot(page, testInfo, 'agenda-editor')
    await expectNoA11yViolations(page)

    await pickOption(service, { value: ids.pilates })
    await expect(
      editor.getByText('Il pacchetto non è valido per il nuovo servizio: rimosso.'),
    ).toBeVisible()
    await expectSelectValue(pkg, '')
    await expectOptions(pkg, ['No', /6 lezioni rimaste su 10/])
    await pickOption(pkg, { value: ids.martinaPackage })
    await expectSelectValue(service, ids.personal)
    await editor.getByRole('button', { name: 'Programma' }).click()
    await expect(editor).toBeHidden()
    const created = page
      .getByTestId(mobile ? 'session-card' : 'session-block')
      .filter({ hasText: 'Martina Rossi' })
    await expect(created).toHaveCount(1)
    await expect(created).toHaveAttribute('data-status', 'PLANNED')
    await expect(created).toContainText('15:00')
  })

  test('reuses the last direct appointment when booking the same client again', async ({
    page,
  }) => {
    await login(page, '/agenda')
    const day = await localDay(page, { weekday: 8 })
    const openEditor = async (time: string) => {
      await page.goto(`/agenda?appuntamento=new&inizio=${day}T${time}`)
      const editor = page.getByRole('dialog', { name: 'Nuovo appuntamento' })
      await editor.getByRole('combobox', { name: 'Cliente' }).fill('lorenzo')
      await page.getByRole('option', { name: /Lorenzo Ricci/ }).click()
      return editor
    }

    const first = await openEditor('16:00')
    await expectSelectValue(first.getByLabel('Servizio'), ids.personal)
    await pickOption(first.getByLabel('Servizio'), { value: ids.pilates })
    await first.getByLabel('Prezzo concordato (€)').fill('21,00')
    const duration = first.getByLabel('Durata', { exact: true })
    await duration.fill('45')
    await duration.press('Tab')
    await first.getByRole('button', { name: 'Programma' }).click()
    await expect(first).toBeHidden()

    const next = await openEditor('17:00')
    await expectSelectValue(next.getByLabel('Servizio'), ids.pilates)
    await expect(next.getByLabel('Prezzo concordato (€)')).toHaveValue('21,00')
    await expect(next.getByLabel('Durata', { exact: true })).toHaveValue('45')
    await expect(next.getByLabel('Ora di inizio')).toHaveValue('17:00')
  })

  test('group appointment with two participants', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo)
    await login(page, '/agenda')
    const monday = await localDay(page, { weekday: 8 })
    await page.getByRole('button', { name: 'Nuovo appuntamento', exact: true }).click()
    const editor = page.getByRole('dialog', { name: 'Nuovo appuntamento' })
    await editor.getByRole('combobox', { name: 'Cliente' }).fill('lorenzo')
    await page.getByRole('option', { name: /Lorenzo Ricci/ }).click()
    await expectSelectValue(editor.getByLabel('Servizio'), ids.personal)
    await editor.getByRole('button', { name: 'Aggiungi partecipante' }).click()
    const row = editor.getByTestId('participant-row')
    await expect(row.getByText('Cliente', { exact: true })).toBeVisible()
    await row.getByRole('combobox', { name: 'Cliente' }).fill('elena')
    await page.getByRole('option', { name: /Elena De Luca/ }).click()
    await editor.getByLabel('Data').fill(monday)
    await editor.getByLabel('Ora di inizio').fill('16:00')
    await editor.getByRole('button', { name: 'Programma' }).click()
    await expect(editor).toBeHidden()

    await page.goto(`/agenda?vista=giorno&data=${monday}`)
    const group = page
      .getByTestId(mobile ? 'session-card' : 'session-block')
      .filter({ hasText: 'Lorenzo Ricci' })
    await expect(group).toContainText('Elena De Luca')
    await expect(group).toHaveAttribute('data-status', 'PLANNED')
  })

  test('group appointment: one Nero and one Bianco direct payer, shown as labels', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo)
    await login(page, '/agenda')
    const monday = await localDay(page, { weekday: 8 })
    await page.getByRole('button', { name: 'Nuovo appuntamento', exact: true }).click()
    const editor = page.getByRole('dialog', { name: 'Nuovo appuntamento' })
    await editor.getByRole('combobox', { name: 'Cliente' }).fill('lorenzo')
    await page.getByRole('option', { name: /Lorenzo Ricci/ }).click()
    await expectSelectValue(editor.getByLabel('Servizio'), ids.personal)
    await editor.getByRole('button', { name: 'Aggiungi partecipante' }).click()
    const row = editor.getByTestId('participant-row')
    await row.getByRole('combobox', { name: 'Cliente' }).fill('elena')
    await page.getByRole('option', { name: /Elena De Luca/ }).click()
    // Cash defaults to Nero for both; Elena is switched to Bianco and keeps it.
    const accounting = editor.getByTestId('participant-accounting')
    await expect(accounting).toHaveCount(2)
    await expect(accounting.first().getByRole('radio', { name: 'Nero' })).toBeChecked()
    await row.getByRole('radio', { name: 'Bianco' }).click()
    await expect(row.getByRole('radio', { name: 'Bianco' })).toBeChecked()
    await editor.getByLabel('Data').fill(monday)
    await editor.getByLabel('Ora di inizio').fill('16:00')
    if (mobile) {
      await accounting.first().scrollIntoViewIfNeeded()
      await page.screenshot({
        path: `${process.env.SCREENSHOT_DIR ?? 'test-results/screenshots'}/${testInfo.project.name}-agenda-editor-participants.png`,
      })
    }
    await editor.getByRole('button', { name: 'Programma' }).click()
    await expect(editor).toBeHidden()

    await page.goto(`/agenda?vista=giorno&data=${monday}`)
    const group = page
      .getByTestId(mobile ? 'session-card' : 'session-block')
      .filter({ hasText: 'Lorenzo Ricci' })
    await expect(group.getByRole('img', { name: 'Contabilità: nero' })).toHaveCount(1)
    await expect(group.getByRole('img', { name: 'Contabilità: bianco' })).toHaveCount(1)
    await expect(group.getByRole('button', { name: /Contabilità/ })).toHaveCount(0)
    await expectNoA11yViolations(page)
  })

  test('PLANNED on a busy slot: 409 → "Salva come provvisorio"', async ({ page }, testInfo) => {
    const mobile = isMobile(testInfo)
    await login(page, '/agenda')
    const today = await localDay(page, { days: 0 })
    await page.goto(`/agenda?vista=giorno&data=${today}&appuntamento=new&inizio=${today}T09:00`)
    const editor = page.getByRole('dialog', { name: 'Nuovo appuntamento' })
    await editor.getByRole('combobox', { name: 'Cliente' }).fill('chiara')
    await page.getByRole('option', { name: /Chiara Marino/ }).click()
    await expectSelectValue(editor.getByLabel('Servizio'), ids.personal)
    await expect(editor.getByTestId('editor-conflicts')).toBeVisible()
    await editor.getByRole('button', { name: 'Programma' }).click()
    const alert = page.getByRole('alertdialog', { name: 'Orario non disponibile' })
    await expect(alert).toContainText("Sovrapposizione con un'altra sessione pianificata.")
    await alert.getByRole('button', { name: 'Salva come provvisorio' }).click()
    await expect(editor).toBeHidden()
    await expect(
      page
        .getByTestId(mobile ? 'session-card' : 'session-block')
        .filter({ hasText: 'Chiara Marino' }),
    ).toHaveAttribute('data-status', 'PROVISIONAL')
  })

  test('reschedule from the detail sheet; screenshot and axe', async ({ page }, testInfo) => {
    await login(page, '/agenda')
    const today = await localDay(page, { days: 0 })
    await page.goto(`/agenda?vista=giorno&data=${today}&sessione=${ids.lorenzoProvisional}`)
    const detail = page.getByTestId('session-detail')
    await expect(detail).toBeVisible()
    await detail.getByRole('button', { name: 'Sposta' }).click()
    const sheet = page.getByRole('dialog', { name: 'Sposta appuntamento' })
    await expect(sheet.getByTestId('current-start')).toContainText('11:00')
    await expect(sheet.getByTestId('quick-choices')).toBeVisible()
    await sheet.getByLabel('Ora di inizio').fill('20:00')
    await shot(page, testInfo, 'agenda-reschedule')
    await expectNoA11yViolations(page)
    await sheet.getByRole('button', { name: 'Sposta', exact: true }).click()
    await expect(page.getByText('Appuntamento spostato')).toBeVisible()
    await expect(sheet).toBeHidden()
    await expect(detail).toContainText('20:00')
    await detail.getByRole('button', { name: 'Sposta' }).click()
    const tomorrow = await localDay(page, { days: 1 })
    await sheet.getByLabel('Data').fill(tomorrow)
    await sheet.getByRole('button', { name: 'Sposta', exact: true }).click()
    await expect(sheet).toBeHidden()
    await expect(page).toHaveURL(new RegExp(`data=${today}`))
    await page.getByRole('dialog').getByRole('button', { name: 'Vai al giorno' }).click()
    await expect(page).toHaveURL(new RegExp(`data=${tomorrow}`))
    const moved = session(page, isMobile(testInfo), ids.lorenzoProvisional)
    await expect(moved).toHaveClass(/agenda-moved/)
    await expect(moved.getByRole('button', { name: /20:00/ }).first()).toBeFocused()
  })

  test('mobile: drag a session to a half-hour and tap the handle to move to another day', async ({ page, context }, testInfo) => {
    test.skip(!isMobile(testInfo), 'mobile day view only')
    await login(page, '/agenda?vista=giorno')
    const card = session(page, true, ids.martinaToday)
    const handle = card.getByTestId('mobile-drag-handle')
    await handle.scrollIntoViewIfNeeded()
    const source = await handle.boundingBox()
    expect(source).not.toBeNull()
    const cdp = await context.newCDPSession(page)
    const point = { x: source!.x + source!.width / 2, y: source!.y + source!.height / 2 }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: point.x, y: point.y + 8 }],
    })
    await expect(page.getByRole('status').getByRole('button', { name: 'Annulla' })).toBeVisible()
    const row = page.locator('[data-testid="hour-row"][data-hour="10"]')
    await row.evaluate((element) => element.scrollIntoView({ block: 'center' }))
    const box = await row.boundingBox()
    expect(box).not.toBeNull()
    const destination = { x: box!.x + box!.width / 2, y: box!.y + box!.height * 0.75 }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [destination] })
    await expect(page.getByRole('status').filter({ hasText: '10:30' })).toBeVisible()
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(card).toContainText('10:30 – 11:30')
    await handle.scrollIntoViewIfNeeded()
    const newSource = await handle.boundingBox()
    expect(newSource).not.toBeNull()
    const nextPoint = {
      x: newSource!.x + newSource!.width / 2,
      y: newSource!.y + newSource!.height / 2,
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [nextPoint] })
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: nextPoint.x, y: nextPoint.y + 8 }],
    })
    await expect(page.getByRole('status').getByRole('button', { name: 'Annulla' })).toBeVisible()
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    await expect(card).toContainText('10:30 – 11:30')
    await handle.tap()
    await expect(page.getByRole('dialog', { name: 'Sposta appuntamento' })).toBeVisible()
    await cdp.detach()
  })

  test('desktop: full-width week, keyboard sidebar and grouped appointment actions', async ({ page }, testInfo) => {
    test.skip(isMobile(testInfo), 'desktop week grid')
    await page.setViewportSize({ width: 1680, height: 900 })
    await login(page, '/agenda?vista=settimana')
    const grid = page.getByTestId('week-grid')
    await expect(grid).toBeVisible()
    const before = await grid.evaluate((el) => el.clientWidth)
    expect(before).toBeGreaterThan(1200)
    const sidebar = page.getByTestId('sidebar')
    const collapse = sidebar.getByRole('button', { name: 'Riduci barra laterale' })
    await collapse.focus()
    await page.keyboard.press('Enter')
    const expand = sidebar.getByRole('button', { name: 'Espandi barra laterale' })
    await expect(expand).toHaveAttribute('aria-expanded', 'false')
    expect(await grid.evaluate((el) => el.clientWidth)).toBeGreaterThan(before + 160)
    await expect(sidebar.getByRole('link', { name: 'Agenda' })).toHaveAttribute('aria-current', 'page')
    await page.reload()
    await expand.press('Space')
    await expect(collapse).toHaveAttribute('aria-expanded', 'true')

    const group = session(page, false, ids.groupToday)
    await group.scrollIntoViewIfNeeded()
    const groupBox = await group.boundingBox()
    const notes = await group.getByText('Portare gli elastici nuovi.', { exact: true }).boundingBox()
    if (!groupBox || !notes) throw new Error('Missing week card layout')
    expect(notes.height).toBeGreaterThan(10)
    expect(notes.y + notes.height).toBeLessThanOrEqual(groupBox.y + groupBox.height)
    await expect(group.getByTestId('session-package')).toHaveCount(2)
    await expect(group.getByTestId('block-payment').filter({ hasText: /15,00\s€/ })).toHaveCount(1)
    const menu = page.getByRole('button', { name: /Azioni appuntamento 17:00.*Elena/ })
    await menu.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Sposta' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toBeFocused()
    await group.getByRole('button', { name: /^17:00.*Elena/ }).press('Enter')
    await expect(page.getByRole('dialog', { name: 'Pilates' })).toBeVisible()
  })

  test('desktop: drag a block within a day and across the week', async ({ page }, testInfo) => {
    test.skip(isMobile(testInfo), 'drag-and-drop lives on the desktop grid')
    await login(page, '/agenda')
    const today = await localDay(page, { days: 0 })
    const block = session(page, false, ids.martinaToday)
    await expect(block).toHaveAttribute('data-start', `${today}T09:00`)
    const target = page.locator(
      `[data-testid="grid-day"][data-date="${today}"] [data-testid="grid-slot"][data-start="${today}T08:30"]`,
    )
    const dragTo = async (slot: Locator) => {
      await slot.scrollIntoViewIfNeeded()
      const [b, cell] = await Promise.all([block.boundingBox(), slot.boundingBox()])
      if (!b || !cell) throw new Error('grid not laid out')
      const grabY = 10
      await page.mouse.move(b.x + b.width / 2, b.y + grabY)
      await page.mouse.down()
      await page.mouse.move(cell.x + cell.width / 2, cell.y + grabY, { steps: 10 })
    }
    await dragTo(target)
    const preview = page.getByTestId('drop-preview')
    await expect(preview).toHaveAttribute('data-state', 'free')
    await expect(preview).toContainText('08:30 – 09:30')
    await expect(block).toBeHidden()
    await expect(page.getByTestId('drag-banner')).toContainText('08:30 – 09:30')
    await page.mouse.up()
    await expect(page.getByText('Appuntamento spostato')).toBeVisible()
    await expect(block).toHaveAttribute('data-start', `${today}T08:30`)

    const monday = await localDay(page, { weekday: 1 })
    const otherDay = monday === today ? await localDay(page, { weekday: 2 }) : monday
    const otherSlot = page.locator(`[data-testid="grid-slot"][data-start="${otherDay}T07:00"]`)
    await dragTo(otherSlot)
    await expect(preview).toContainText('07:00 – 08:00')
    await page.mouse.move(0, 0)
    await expect(preview).toHaveCount(0)
    await page.mouse.up()
    await expect(block).toHaveAttribute('data-start', `${today}T08:30`)

    await dragTo(otherSlot)
    await page.mouse.up()
    await expect(block).toHaveAttribute('data-start', `${otherDay}T07:00`)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('deep link /agenda?vista=giorno&data=&sessione= opens the detail; screenshot and axe', async ({
    page,
  }, testInfo) => {
    await login(page, '/agenda')
    const today = await localDay(page, { days: 0 })
    await page.goto(`/agenda?vista=giorno&data=${today}&sessione=${ids.groupToday}`)
    const sheet = page.getByRole('dialog', { name: 'Pilates' })
    await expect(sheet).toBeVisible()
    await expect(sheet.getByTestId('session-status')).toHaveText('Programmata')
    await expect(sheet.getByRole('heading', { name: 'Partecipanti' })).toBeVisible()
    await expect(sheet).toContainText('Elena De Luca')
    await expect(sheet).toContainText('Portare gli elastici nuovi.')
    await shot(page, testInfo, 'agenda-detail')
    await expectNoA11yViolations(page)
    await sheet.getByRole('button', { name: 'Chiudi' }).first().click()
    await expect(sheet).toBeHidden()
    await expect(page).not.toHaveURL(/sessione=/)
  })
})
