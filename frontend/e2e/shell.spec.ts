import type { Page } from '@playwright/test'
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
    expect(tab.truncated, `${tab.text} truncated`).toBe(false)
    expect(tab.width, `${tab.text} width`).toBeGreaterThanOrEqual(44)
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

  test('navigation: bottom tabs on mobile, sidebar on desktop', async ({ page }, testInfo) => {
    await login(page)
    // Landing page: the overview (DEFAULT_PATH).
    await expect(page).toHaveURL(/\/panoramica$/)
    await expect(page.getByRole('heading', { name: 'Panoramica', level: 1 })).toBeVisible()
    await page.goto('/')
    await expect(page).toHaveURL(/\/panoramica$/)
    const tabBar = page.getByTestId('bottom-tab-bar')
    const sidebar = page.getByTestId('sidebar')
    if (isMobile(testInfo)) {
      await expect(tabBar).toBeVisible()
      await expect(sidebar).toBeHidden()
      await expect(tabBar.getByRole('link')).toHaveText([
        'Panoramica',
        'Agenda',
        'Clienti',
        'Pacchetti',
        'Spese',
        'Servizi',
      ])
    } else {
      await expect(sidebar).toBeVisible()
      await expect(tabBar).toBeHidden()
      await expect(sidebar.getByText('Il tuo studio')).toBeVisible()
      await expect(sidebar.getByText('Applicazione')).toBeVisible()
      await expect(sidebar.getByRole('link')).toHaveText([
        'Panoramica',
        'Agenda',
        'Clienti',
        'Corsi',
        'Pacchetti',
        'Spese',
        'Servizi',
        'Utenti e studi',
        'Impostazioni',
      ])
      await expect(sidebar.getByTestId('sidebar-user')).toHaveText('Paola')
    }
    const nav = isMobile(testInfo) ? tabBar : sidebar
    await expect(nav.getByRole('link', { name: 'Panoramica' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await nav.getByRole('link', { name: 'Clienti' }).click()
    await expect(page).toHaveURL(/\/clienti$/)
    await expect(nav.getByRole('link', { name: 'Clienti' })).toHaveAttribute('aria-current', 'page')
    await shot(page, testInfo, 'clients')

    // Mobile: Corsi and Impostazioni are not tabs; the header menu button opens the "Altro" page.
    const openSection = async (name: string) => {
      if (isMobile(testInfo)) {
        if (name === 'Spese' || name === 'Servizi') {
          await tabBar.getByRole('link', { name }).click()
        } else {
          await page.getByTestId('more-nav-button').click()
          await expect(page).toHaveURL(/\/altro$/)
          await page.getByTestId('more-list').getByRole('link', { name }).click()
        }
      } else {
        await sidebar.getByRole('link', { name }).click()
      }
    }
    const currentLink = (name: string) =>
      isMobile(testInfo) && name !== 'Impostazioni' && name !== 'Corsi'
        ? tabBar.getByRole('link', { name })
        : sidebar.getByRole('link', { name })
    if (isMobile(testInfo)) {
      await expect(page.getByRole('link', { name: 'Menu', exact: true })).toBeVisible()
      await page.getByTestId('more-nav-button').click()
      await expect(page).toHaveURL(/\/altro$/)
      await expect(page.getByRole('heading', { name: 'Altro', level: 1 })).toBeVisible()
      await expect(page.getByTestId('more-list').getByRole('link')).toHaveText([
        'Corsi',
        'Utenti e studi',
        'Impostazioni',
      ])
      await shot(page, testInfo, 'more')
      await expectNoA11yViolations(page)
    } else {
      // "Altro" is a mobile page: on desktop the sidebar already lists every section.
      await page.goto('/altro')
      await expect(page).toHaveURL(/\/panoramica$/)
    }
    await openSection('Spese')
    await expect(page).toHaveURL(/\/spese$/)
    await expect(page.getByRole('heading', { name: 'Spese', level: 1 })).toBeVisible()
    await expect(currentLink('Spese')).toHaveAttribute('aria-current', 'page')
    await shot(page, testInfo, 'expenses')
    await openSection('Impostazioni')
    await expect(page).toHaveURL(/\/impostazioni$/)
    await expect(page.getByRole('heading', { name: 'Impostazioni', level: 1 })).toBeVisible()
    if (!isMobile(testInfo)) {
      await expect(currentLink('Impostazioni')).toHaveAttribute('aria-current', 'page')
    }
    // The phase-2 areas are reachable from the main navigation.
    for (const [name, path] of [
      ['Agenda', /\/agenda$/],
      ...(isMobile(testInfo) ? [] : ([['Corsi', /\/corsi$/]] as const)),
      ['Pacchetti', /\/pacchetti$/],
    ] as const) {
      await nav.getByRole('link', { name }).click()
      await expect(page).toHaveURL(path)
      await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
      await expect(nav.getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
    }

    await nav.getByRole('link', { name: 'Clienti' }).click()
    await expect(page).toHaveURL(/\/clienti$/)

    // Unknown paths stay inside the shell.
    await page.goto('/pagina-inesistente')
    await expect(page.getByRole('heading', { name: 'Pagina non trovata' })).toBeVisible()
    await page.getByRole('link', { name: "Torna all'inizio" }).click()
    await expect(page).toHaveURL(/\/panoramica$/)
  })

  test('narrow phone (360px): first four tabs plus "Altro" with the rest', async ({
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
      'Spese',
      'Servizi',
      'Utenti e studi',
      'Impostazioni',
    ])
    await page.getByTestId('more-list').getByRole('link', { name: 'Servizi' }).click()
    await expect(page).toHaveURL(/\/servizi$/)
    await expect(tabBar.getByRole('link', { name: 'Altro' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  test('375px phone: compact bar, labels not truncated, tabs at least 44px wide', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobile(testInfo), 'bottom bar is a mobile layout')
    // Six tabs truncate "Panoramica" at 375px: the compact threshold is 400px.
    await page.setViewportSize({ width: 375, height: 667 })
    await login(page)
    await expect(page.getByTestId('bottom-tab-bar').getByRole('link')).toHaveCount(5)
    await expectTabsFit(page)
  })

  test('400px phone keeps the six tabs, none truncated, each at least 44px wide', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobile(testInfo), 'bottom bar is a mobile layout')
    await page.setViewportSize({ width: 400, height: 800 })
    await login(page)
    await expect(page.getByTestId('bottom-tab-bar').getByRole('link')).toHaveCount(6)
    await expectTabsFit(page)
    await expect(page.getByTestId('more-nav-button')).toBeVisible()
  })

  test('theme choice persists across reloads and applies before first paint', async ({
    page,
  }, testInfo) => {
    await login(page, '/impostazioni')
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
    await login(page, '/impostazioni')
    await expect(page.getByRole('heading', { name: 'Aspetto' })).toBeVisible()
    await expect(page.getByTestId('settings-display-name')).toHaveText('Paola')
    await shot(page, testInfo, 'settings')
    await expectNoA11yViolations(page)
  })

  test('change password validates and succeeds against the mock', async ({ page }) => {
    await login(page, '/impostazioni')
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
