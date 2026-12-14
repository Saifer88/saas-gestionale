import type { Page } from '@playwright/test'
import { expect, expectNoA11yViolations, isMobile, login, shot, test } from './fixtures'

async function openSection(page: Page, name: string, mobile: boolean) {
  if (mobile) {
    const menu = page.getByRole('dialog', { name: 'Menu', exact: true })
    if (!(await menu.isVisible()))
      await page.getByRole('button', { name: 'Menu', exact: true }).click()
    await menu.getByRole('link', { name, exact: true }).click()
    await expect(menu).toBeHidden()
  } else {
    await page.getByTestId('sidebar').getByRole('link', { name, exact: true }).click()
  }
}
test.describe('app shell', () => {
  test('login page renders and is accessible', async ({ page }, testInfo) => {
    await page.goto('/clienti')
    await expect(page).toHaveURL(/\/login\?next=%2Fclienti$/)
    await expect(page.getByRole('heading', { name: 'Accedi', level: 1 })).toBeVisible()
    await expect(page.getByText('Modalità demo')).toBeVisible()
    await shot(page, testInfo, 'login')
    await expectNoA11yViolations(page)
  })

  test('login validation, then sign in to the next page', async ({ page }) => {
    await page.goto('/login?next=%2Fspese')
    await page.getByRole('button', { name: 'Accedi', exact: true }).click()
    await expect(page.getByText('Inserisci la tua email.')).toBeVisible()
    await expect(page.getByText('Inserisci la password.')).toBeVisible()

    await page.getByRole('button', { name: 'Usa credenziali demo' }).click()
    await page.getByRole('button', { name: 'Accedi', exact: true }).click()
    await expect(page).toHaveURL(/\/spese$/)
    await expect(page.getByRole('heading', { name: 'Spese', level: 1 })).toBeVisible()
  })

  test('navigation: right-hand menu on mobile, sidebar on desktop', async ({ page }, testInfo) => {
    await login(page)
    await expect(page).toHaveURL(/\/panoramica$/)
    await expect(page.getByRole('heading', { name: 'Panoramica', level: 1 })).toBeVisible()
    await page.goto('/')
    await expect(page).toHaveURL(/\/panoramica$/)
    const sidebar = page.getByTestId('sidebar')
    if (isMobile(testInfo)) {
      await expect(page.getByTestId('bottom-tab-bar')).toBeVisible()
      await expect(sidebar).toBeHidden()
      await page.getByRole('button', { name: 'Menu', exact: true }).click()
      const menu = page.getByRole('dialog', { name: 'Menu', exact: true })
      await expect(menu).toHaveAttribute('data-vaul-drawer-direction', 'right')
      await expect(menu.getByRole('link')).toHaveText([
        'Panoramica',
        'Oggi',
        'Agenda',
        'Clienti',
        'Corsi',
        'Pacchetti',
        'Spese',
        'Servizi',
        'Conversioni',
        'Utenti e studi',
        'Impostazioni',
      ])
      await expect(menu.getByRole('link', { name: 'Panoramica' })).toHaveAttribute(
        'aria-current',
        'page',
      )
      await shot(page, testInfo, 'mobile-menu')
      await expectNoA11yViolations(page)
      await menu.getByRole('button', { name: 'Chiudi' }).click()
      await expect(menu).toBeHidden()
    } else {
      await expect(page.getByTestId('bottom-tab-bar')).toBeHidden()
      await expect(sidebar).toBeVisible()
      await expect(sidebar.getByTestId('sidebar-user')).toHaveText('Paola')
      await page.goto('/altro')
      await expect(page).toHaveURL(/\/panoramica$/)
    }
    for (const [name, path] of [
      ['Clienti', /\/clienti$/],
      ['Spese', /\/spese$/],
      ['Servizi', /\/servizi$/],
      ['Impostazioni', /\/impostazioni(\/notifiche)?$/],
      ['Agenda', /\/agenda$/],
      ['Corsi', /\/corsi$/],
      ['Pacchetti', /\/pacchetti$/],
    ] as const) {
      await openSection(page, name, isMobile(testInfo))
      await expect(page).toHaveURL(path)
      await expect(
        page.getByRole('heading', {
          name: name === 'Servizi' ? 'Servizi e tariffe' : name,
          level: 1,
        }),
      ).toBeVisible()
    }
    await page.goto('/pagina-inesistente')
    await expect(page.getByRole('heading', { name: 'Pagina non trovata' })).toBeVisible()
    await page.getByRole('link', { name: "Torna all'inizio" }).click()
    await expect(page).toHaveURL(/\/panoramica$/)
  })

  for (const width of [360, 375, 412]) {
    test(`phone ${String(width)}px: bottom tabs navigate and mark the active page`, async ({
      page,
    }, testInfo) => {
      test.skip(!isMobile(testInfo), 'mobile navigation')
      await page.setViewportSize({ width, height: 850 })
      await login(page)
      const tabBar = page.getByTestId('bottom-tab-bar')
      await expect(tabBar).toBeVisible()
      await expect(tabBar.getByRole('link')).toHaveText([
        'Panoramica',
        'Clienti',
        'Agenda',
        'Pacchetti',
        'Spese',
      ])
      const current = tabBar.locator('a[aria-current="page"]')
      const clients = tabBar.getByRole('link', { name: 'Clienti', exact: true })
      const agenda = tabBar.getByRole('link', { name: 'Agenda', exact: true })
      const agendaBadge = agenda.locator('span').first()
      const background = () => agendaBadge.evaluate((el) => getComputedStyle(el).backgroundColor)
      const idleBackground = await background()
      expect(idleBackground).not.toBe('rgba(0, 0, 0, 0)')
      const iconWidth = (link: typeof clients) => link.locator('svg').evaluate((el) => el.getBoundingClientRect().width)
      expect(await iconWidth(agenda)).toBeGreaterThanOrEqual(1.1 * await iconWidth(clients))
      await expect(current).toHaveText('Panoramica')
      await clients.click()
      await expect(page).toHaveURL(/\/clienti$/)
      await expect(current).toHaveText('Clienti')
      await agenda.click()
      await expect(current).toHaveText('Agenda')
      await expect.poll(background).not.toBe(idleBackground)
      // "Oggi" is a page opened from the header bell, not a tab.
      await page.getByTestId('today-button').click()
      await expect(page).toHaveURL(/\/panoramica\/oggi$/)
      await expect(page.getByRole('heading', { level: 1, name: 'Oggi' })).toBeVisible()
      await openSection(page, 'Servizi', true)
      await expect(page).toHaveURL(/\/servizi$/)
      await expect(current).toHaveCount(0)
      await tabBar.getByRole('link', { name: 'Spese', exact: true }).click()
      await expect(current).toHaveText('Spese')
    })

    test(`phone ${String(width)}px: fixed title and a menu sliding in from the right`, async ({
      page,
    }, testInfo) => {
      test.skip(!isMobile(testInfo), 'mobile navigation')
      await page.setViewportSize({ width, height: 850 })
      await login(page)
      await expect(page.getByTestId('bottom-tab-bar')).toBeVisible()
      const header = page.getByTestId('page-header')
      await page.evaluate(() => window.scrollTo(0, 900))
      await expect(header).toHaveAttribute('data-compact', 'true')
      const title = header.getByText('Panoramica', { exact: true })
      await expect(title).toHaveCSS('opacity', '1')
      const banner = page.getByTestId('development-banner')
      const bannerBottom = (await banner.count()) ? ((await banner.boundingBox())?.height ?? 0) : 0
      expect((await header.boundingBox())?.y).toBeCloseTo(bannerBottom, 0)
      const before = await header.boundingBox()
      await page.evaluate(() => {
        window.scrollTo(0, 1400)
      })
      expect((await header.boundingBox())?.y).toBeCloseTo(before?.y ?? 0, 0)
      if (width === 412) {
        await page.screenshot({ path: testInfo.outputPath('sticky-header.png') })
      }
      await page.getByRole('button', { name: 'Menu', exact: true }).click()
      const menu = page.getByRole('dialog', { name: 'Menu', exact: true })
      await expect(menu).toBeVisible()
      expect(await menu.evaluate((node) => getComputedStyle(node).animationName)).toBe(
        'slideFromRight',
      )
      expect(await menu.evaluate((node) => getComputedStyle(node).animationDuration)).toBe('0.28s')
      await expect(page).toHaveURL(/\/panoramica$/)
      await menu.getByRole('button', { name: 'Chiudi' }).click()
      await expect(menu).toBeHidden()
      await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeFocused()
    })
  }

  test('mobile menu respects reduced motion and closes with Escape', async ({ page }, testInfo) => {
    test.skip(!isMobile(testInfo), 'mobile navigation')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await login(page)
    const trigger = page.getByRole('button', { name: 'Menu', exact: true })
    await trigger.click()
    const menu = page.getByRole('dialog', { name: 'Menu', exact: true })
    await expect(menu).toBeVisible()
    const duration = await menu.evaluate((node) =>
      parseFloat(getComputedStyle(node).animationDuration),
    )
    expect(duration).toBeLessThan(0.001)
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(trigger).toBeFocused()
  })

  test('theme choice persists across reloads and applies before first paint', async ({
    page,
  }, testInfo) => {
    await login(page, '/impostazioni/aspetto')
    const html = page.locator('html')
    const systemDark = testInfo.project.name.endsWith('dark')
    await expect(html).toHaveClass(systemDark ? /dark/ : /^(?!.*dark)/)

    const target = systemDark ? 'Chiaro' : 'Scuro'
    await page.getByRole('radio', { name: target }).click()
    await expect(page.getByRole('radio', { name: target })).toHaveAttribute('aria-checked', 'true')
    if (systemDark) await expect(html).not.toHaveClass(/dark/)
    else await expect(html).toHaveClass(/dark/)
    expect(await page.evaluate(() => localStorage.getItem('gestionale.theme'))).toBe(
      systemDark ? 'light' : 'dark',
    )

    // The class must already be right when the HTML is parsed (theme-init.js in <head>).
    const classAtParse = page
      .waitForEvent('domcontentloaded')
      .then(() => page.evaluate(() => document.documentElement.classList.contains('dark')))
    await page.reload()
    expect(await classAtParse).toBe(!systemDark)
    await expect(page.getByRole('radio', { name: target })).toHaveAttribute('aria-checked', 'true')
    const themeColor = await page
      .locator('meta[name="theme-color"]')
      .first()
      .getAttribute('content')
    expect(themeColor).toBe(systemDark ? '#fbf9f6' : '#111111')

    await page.getByRole('radio', { name: 'Sistema' }).click()
    if (systemDark) await expect(html).toHaveClass(/dark/)
    else await expect(html).not.toHaveClass(/dark/)
  })

  test('settings page is accessible', async ({ page }, testInfo) => {
    await login(page, '/impostazioni/account')
    await expect(page.getByRole('heading', { name: 'Account' })).toBeVisible()
    await expect(page.getByTestId('settings-display-name')).toHaveText('Paola')
    await shot(page, testInfo, 'settings')
    await expectNoA11yViolations(page)
  })

  test('change password validates and succeeds against the mock', async ({ page }) => {
    await login(page, '/impostazioni/account')
    await page.getByLabel('Password attuale').fill('demo1234')
    await page.getByLabel('Nuova password', { exact: true }).fill('corta')
    await page.getByRole('button', { name: 'Aggiorna password' }).click()
    await expect(page.getByText('La nuova password deve avere almeno 8 caratteri')).toBeVisible()

    await page.getByLabel('Nuova password', { exact: true }).fill('nuovapassword')
    await page.getByLabel('Conferma nuova password').fill('nuovapassword')
    await page.getByRole('button', { name: 'Aggiorna password' }).click()
    await expect(page.getByText('Password aggiornata')).toBeVisible()
  })

  test('logout returns to login and protects the app', async ({ page }, testInfo) => {
    await login(page, '/impostazioni')
    if (isMobile(testInfo)) {
      await page.getByRole('main').getByRole('button', { name: 'Esci' }).click()
    } else {
      await page.getByTestId('sidebar').getByRole('button', { name: 'Esci' }).click()
    }
    const dialog = page.getByRole('alertdialog', { name: "Uscire dall'account?" })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Esci' }).click()
    await expect(page).toHaveURL(/\/login$/)
    expect(await page.evaluate(() => localStorage.getItem('gestionale.session'))).toBeNull()

    await page.goto('/spese')
    await expect(page).toHaveURL(/\/login\?next=%2Fspese$/)
  })
})
