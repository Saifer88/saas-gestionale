import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub


p = 'e2e/shell.spec.ts'
s = open(p).read()


import re


def rep(a, b):
    global s
    pat = re.escape(a).replace('\\\n', '\n\n?')
    m = re.search(pat, s)
    assert m, a[:80]
    s = s[:m.start()] + b + s[m.end():]


rep("""    await login(page)
    await expect(page).toHaveURL(/\\/clienti$/)
    const tabBar""", """    await login(page)
    // Landing page: the overview (DEFAULT_PATH).
    await expect(page).toHaveURL(/\\/panoramica$/)
    await expect(page.getByRole('heading', { name: 'Panoramica', level: 1 })).toBeVisible()
    await page.goto('/')
    await expect(page).toHaveURL(/\\/panoramica$/)
    const tabBar""")
rep("""      await expect(tabBar.getByRole('link')).toHaveText([
        'Agenda',
        'Clienti',
        'Pacchetti',
        'Spese',
        'Servizi',
      ])
    } else {""", """      await expect(tabBar.getByRole('link')).toHaveText([
        'Panoramica',
        'Agenda',
        'Clienti',
        'Pacchetti',
        'Spese',
        'Servizi',
      ])
    } else {""")
rep("""      await expect(sidebar.getByRole('link')).toHaveText([
        'Agenda',""", """      await expect(sidebar.getByRole('link')).toHaveText([
        'Panoramica',
        'Agenda',""")
rep("""    const nav = isMobile(testInfo) ? tabBar : sidebar
    await expect(nav.getByRole('link', { name: 'Clienti' })).toHaveAttribute('aria-current', 'page')
    await shot(page, testInfo, 'clients')""", """    const nav = isMobile(testInfo) ? tabBar : sidebar
    await expect(nav.getByRole('link', { name: 'Panoramica' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await nav.getByRole('link', { name: 'Clienti' }).click()
    await expect(page).toHaveURL(/\\/clienti$/)
    await expect(nav.getByRole('link', { name: 'Clienti' })).toHaveAttribute('aria-current', 'page')
    await shot(page, testInfo, 'clients')""")
rep("""      await page.goto('/altro')
      await expect(page).toHaveURL(/\\/clienti$/)""", """      await page.goto('/altro')
      await expect(page).toHaveURL(/\\/panoramica$/)""")
rep("""    await page.getByRole('link', { name: "Torna all'inizio" }).click()
    await expect(page).toHaveURL(/\\/clienti$/)""", """    await page.getByRole('link', { name: "Torna all'inizio" }).click()
    await expect(page).toHaveURL(/\\/panoramica$/)""")

a = s.index("  test('very narrow phone (320px)")
b = s.index("  test('theme choice persists")
s = s[:a] + """  test('narrow phone (360px): first four tabs plus "Altro" with the rest', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobile(testInfo), 'bottom bar is a mobile layout')
    await page.setViewportSize({ width: 360, height: 740 })
    await login(page)
    const tabBar = page.getByTestId('bottom-tab-bar')
    await expect(tabBar.getByRole('link')).toHaveText([
      'Panoramica',
      'Agenda',
      'Clienti',
      'Pacchetti',
      'Altro',
    ])
    await expectTabsFit(page)
    // The header menu button is redundant here: "Altro" is a tab.
    await expect(page.getByTestId('more-nav-button')).toHaveCount(0)
    await tabBar.getByRole('link', { name: 'Altro' }).click()
    await expect(page.getByTestId('more-list').getByRole('link')).toHaveText([
      'Corsi',
      'Pacchetti' === 'x' ? '' : 'Spese',
      'Servizi',
      'Impostazioni',
    ])
    await page.getByTestId('more-list').getByRole('link', { name: 'Servizi' }).click()
    await expect(page).toHaveURL(/\\/servizi$/)
    await expect(tabBar.getByRole('link', { name: 'Altro' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  test('375px phone keeps the six tabs, none truncated, each at least 44px wide', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobile(testInfo), 'bottom bar is a mobile layout')
    await page.setViewportSize({ width: 375, height: 667 })
    await login(page)
    await expect(page.getByTestId('bottom-tab-bar').getByRole('link')).toHaveCount(6)
    await expectTabsFit(page)
    await expect(page.getByTestId('more-nav-button')).toBeVisible()
  })

""" + s[b:]
s = s.replace("      'Pacchetti' === 'x' ? '' : 'Spese',\n", "      'Spese',\n")
rep("""import { expect, expectNoA11yViolations, isMobile, login, shot, test } from './fixtures'
""", """import type { Page } from '@playwright/test'
import { expect, expectNoA11yViolations, isMobile, login, shot, test } from './fixtures'

/** Every tab label is shown in full and every tab is a 44px+ touch target. */
async function expectTabsFit(page: Page) {
  const tabs = await page
    .getByTestId('bottom-tab-bar')
    .getByRole('link')
    .evaluateAll((links) =>
      links.map((link) => {
        const label = link.querySelector('span')
        const box = link.getBoundingClientRect()
        return {
          text: link.textContent,
          width: box.width,
          truncated: label ? label.scrollWidth > label.clientWidth : true,
        }
      }),
    )
  for (const tab of tabs) {
    expect(tab.truncated, `${String(tab.text)} truncated`).toBe(false)
    expect(tab.width, `${String(tab.text)} width`).toBeGreaterThanOrEqual(44)
  }
}
""")
open(p, 'w').write(s)
print('ok shell')
