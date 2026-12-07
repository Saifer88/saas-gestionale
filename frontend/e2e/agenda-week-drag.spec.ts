import type { CDPSession, Locator } from '@playwright/test'
import { expect, login, test } from './fixtures'

const sessionId = '5e550000-0000-4000-8000-000000000010'

async function touch(cdp: CDPSession, type: 'touchStart' | 'touchMove', item: Locator, dy = 0) {
  const box = await item.boundingBox()
  if (!box) throw new Error('Touch destination not visible')
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 + dy }
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [point] })
}

async function begin(cdp: CDPSession, handle: Locator) {
  await handle.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  await touch(cdp, 'touchStart', handle)
  await touch(cdp, 'touchMove', handle, 10)
  await expect(handle.page().locator('[data-drag-day]')).toHaveCount(7)
}

test.skip(({ isMobile }) => !isMobile, 'Mobile week list only')

test('one continuous touch moves a lesson across the week to a half-hour, with edge scrolling', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 393, height: 390 })
  await login(page, '/agenda?vista=settimana')
  const card = page.locator(`[data-session-id="${sessionId}"]`)
  await expect(card).toContainText('09:00 – 10:00')
  const days = page.getByTestId('week-day')
  // Always move to a different day, including Sunday when it isn't the source.
  const index = (await days.nth(6).locator(`[data-session-id="${sessionId}"]`).count()) ? 0 : 6
  const cdp = await context.newCDPSession(page)
  await begin(cdp, card.getByTestId('mobile-drag-handle'))
  await touch(cdp, 'touchMove', page.locator('[data-drag-day]').nth(index))

  const times = page.locator('[data-drag-scroll]')
  const box = (await times.boundingBox())!
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height - 2 }],
  })
  await expect
    .poll(() => times.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1))
    .toBe(true)
  await touch(cdp, 'touchMove', times.getByText('21:30', { exact: true }))
  await expect(page.getByRole('status').filter({ hasText: '21:30' })).toContainText(
    "Sposta a quest'ora",
  )
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(days.nth(index).locator(`[data-session-id="${sessionId}"]`)).toContainText(
    '21:30 – 22:30',
  )
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await cdp.detach()
})

test('blocked week drops retain the original lesson; cancel and tap remain available', async ({
  page,
  context,
}) => {
  await login(page, '/agenda?vista=settimana')
  const card = page.locator(`[data-session-id="${sessionId}"]`)
  const handle = card.getByTestId('mobile-drag-handle')
  const cdp = await context.newCDPSession(page)
  await begin(cdp, handle)
  await touch(cdp, 'touchMove', page.locator('[data-drag-day]').nth(2))
  await touch(
    cdp,
    'touchMove',
    page.locator('[data-drag-scroll]').getByText('13:30', { exact: true }),
  )
  await expect(page.getByRole('status').filter({ hasText: '13:30' })).toContainText(
    'Fascia non disponibile',
  )
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.getByText('Il trainer non è disponibile in questo orario.')).toBeVisible()
  await expect(card).toContainText('09:00 – 10:00')
  await begin(cdp, handle)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await expect(page.locator('[data-drag-scroll]')).toHaveCount(0)
  await handle.tap()
  await expect(page.getByRole('dialog', { name: 'Sposta appuntamento' })).toBeVisible()
  await cdp.detach()
})

test('dropping on a time without changing the day preserves a non-hour duration', async ({
  page,
  context,
}) => {
  await login(page, '/agenda?vista=settimana')
  const card = page.locator('[data-session-id="5e550000-0000-4000-8000-000000000013"]')
  const day = page.getByTestId('week-day').filter({ has: card })
  const before = await day.getByRole('heading').getAttribute('id')
  const cdp = await context.newCDPSession(page)
  await begin(cdp, card.getByTestId('mobile-drag-handle'))
  await touch(
    cdp,
    'touchMove',
    page.locator('[data-drag-scroll]').getByText('06:30', { exact: true }),
  )
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(card).toContainText('06:30 – 07:20')
  await expect(day.getByRole('heading')).toHaveAttribute('id', before!)
  await cdp.detach()
})
