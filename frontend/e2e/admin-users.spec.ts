import type { Locator, Page } from '@playwright/test'
import { expect, expectNoA11yViolations, isMobile, login, pickOption, shot, test } from './fixtures'

/** Logs in through the form with any account of the mock directory (no shell wait). */
async function signInAs(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Accedi', exact: true }).click()
}

/** Drops the stored session (the mock database survives in this tab's sessionStorage). */
async function signOut(page: Page) {
  await page.evaluate(() => {
    localStorage.removeItem('gestionale.session')
  })
  await page.goto('/login')
}

const accountRow = (page: Page, name: string): Locator =>
  page.getByTestId('account-row').filter({ has: page.getByRole('heading', { name }) })

const studioRow = (page: Page, name: string): Locator =>
  page.getByTestId('studio-row').filter({ has: page.getByRole('heading', { name }) })

async function openRowMenu(row: Locator, name: string) {
  await row.getByRole('button', { name: `Azioni per ${name}` }).click()
}

const closeTemporaryPassword = async (dialog: Locator) => {
  await dialog.getByRole('button', { name: /Ho copiato la password/ }).click()
  await expect(dialog).toBeHidden()
}

test.describe('Utenti e studi: navigation and access', () => {
  test('an open settings tab reads the new account’s preferences after a studio switch', async ({
    page,
    context,
  }) => {
    await login(page, '/impostazioni/agenda')
    const weekends = page.getByRole('switch', { name: 'Mostra sabato e domenica' })
    await weekends.click()
    await expect(weekends).toBeChecked()

    const other = await context.newPage()
    await other.goto('/impostazioni/agenda')
    await signOut(other)
    await expect(page).toHaveURL(/\/login\?next=/)
    await signInAs(other, 'luca@palestra.it', 'qualunque')
    await expect(page).toHaveURL(/\/impostazioni\/agenda$/)
    await expect(weekends).toBeVisible()
    await expect(weekends).not.toBeChecked()
  })

  test('an admin reaches it from the Menu / sidebar, never from the bottom bar', async ({
    page,
  }, testInfo) => {
    await login(page)
    if (isMobile(testInfo)) {
      await expect(page.getByTestId('bottom-tab-bar')).toBeVisible()
      await expect(
        page.getByTestId('bottom-tab-bar').getByRole('link', { name: 'Utenti e studi' }),
      ).toHaveCount(0)
      await page.getByTestId('more-nav-button').click()
      await expect(page.getByTestId('mobile-navigation').getByRole('link')).toHaveText([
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
      await page
        .getByTestId('mobile-navigation')
        .getByRole('link', { name: 'Utenti e studi' })
        .click()
    } else {
      const sidebar = page.getByTestId('sidebar')
      await sidebar.getByRole('link', { name: 'Utenti e studi' }).click()
    }
    await expect(page).toHaveURL(/\/utenti$/)
    await expect(page.getByRole('heading', { name: 'Utenti e studi', level: 1 })).toBeVisible()
    await expect(page.getByTestId('account-row')).toHaveCount(3)
    if (!isMobile(testInfo)) {
      await expect(
        page.getByTestId('sidebar').getByRole('link', { name: 'Utenti e studi' }),
      ).toHaveAttribute('aria-current', 'page')
    }
    await shot(page, testInfo, 'admin-accounts')
    await expectNoA11yViolations(page)
  })

  test('a user account has no entry and sees the 403 view at /utenti', async ({
    page,
  }, testInfo) => {
    await signInAs(page, 'luca@palestra.it', 'qualunque')
    await expect(page.locator('#main')).toBeVisible()
    if (isMobile(testInfo)) {
      await page.getByTestId('more-nav-button').click()
      await expect(page.getByTestId('mobile-navigation').getByRole('link')).toHaveText([
        'Panoramica',
        'Oggi',
        'Agenda',
        'Clienti',
        'Corsi',
        'Pacchetti',
        'Spese',
        'Servizi',
        'Conversioni',
        'Impostazioni',
      ])
    } else {
      const links = page.getByTestId('sidebar').getByRole('link')
      await expect(links).not.toContainText(['Utenti e studi'])
      await expect(links.filter({ hasText: 'Utenti e studi' })).toHaveCount(0)
    }
    await page.goto('/utenti')
    await expect(page.getByText('Non hai accesso a questa sezione')).toBeVisible()
    await expect(page.getByTestId('account-row')).toHaveCount(0)
    await shot(page, testInfo, 'admin-forbidden')
    await expectNoA11yViolations(page)
    await page.getByRole('link', { name: 'Vai alla Panoramica' }).click()
    await expect(page).toHaveURL(/\/panoramica$/)
  })

  test('an anonymous visitor is sent to the login', async ({ page }) => {
    await page.goto('/utenti')
    await expect(page).toHaveURL(/\/login\?next=%2Futenti$/)
  })
})

test.describe('Utenti e studi: accounts', () => {
  test('lists, filters and searches the accounts', async ({ page }) => {
    await login(page, '/utenti')
    const rows = page.getByTestId('account-row')
    await expect(rows).toHaveCount(3)
    await expect(accountRow(page, 'Marta Greco')).toContainText('Disattivato')
    await expect(accountRow(page, 'Paola')).toContainText('Tu')
    await page.getByRole('radio', { name: 'Disattivati' }).click()
    await expect(rows).toHaveCount(1)
    await page.getByRole('radio', { name: 'Tutti' }).click()
    await page.getByRole('searchbox', { name: 'Cerca utenti' }).fill('palestra')
    await expect(rows).toHaveCount(2)
    await page.getByRole('searchbox', { name: 'Cerca utenti' }).fill('zzz')
    await expect(page.getByText('Nessun risultato')).toBeVisible()
  })

  test('creates a user, shows the temporary password once, and the user must set their own', async ({
    page,
    context,
  }, testInfo) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await login(page, '/utenti')

    await page.getByRole('button', { name: 'Nuovo utente' }).click()
    const sheet = page.getByRole('dialog', { name: 'Nuovo utente' })
    await expect(sheet.getByLabel('Nome', { exact: true })).toBeVisible()
    await shot(page, testInfo, 'admin-account-editor')
    await expectNoA11yViolations(page)
    await sheet.getByRole('button', { name: 'Crea utente' }).click()
    await expect(sheet.getByText('Inserisci il nome.')).toBeVisible()
    await sheet.getByLabel('Nome', { exact: true }).fill('Giulia Bianchi')
    await sheet.getByLabel('Email').fill('giulia@palestra.it')
    await sheet.getByRole('button', { name: 'Crea utente' }).click()

    const dialog = page.getByRole('dialog', { name: 'Utente creato' })
    await expect(dialog).toBeVisible()
    const password = (await dialog.getByTestId('temporary-password').textContent()) ?? ''
    expect(password).toMatch(/^[A-HJKMNP-Za-km-z2-9]{12}$/)
    await expect(dialog.getByText(/Non sarà più visibile/)).toBeVisible()
    await shot(page, testInfo, 'admin-temporary-password')
    await expectNoA11yViolations(page)

    await dialog.getByRole('button', { name: 'Copia password' }).click()
    await expect(dialog.getByRole('button', { name: 'Copiata' })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(password)

    // Only the explicit button closes it (Escape does not).
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    await closeTemporaryPassword(dialog)
    await expect(page.getByText(password)).toHaveCount(0)
    await expect(accountRow(page, 'Giulia Bianchi')).toContainText('Password temporanea')

    // First access: the temporary password leads to the forced screen, nothing else is usable.
    await signOut(page)
    await signInAs(page, 'giulia@palestra.it', password)
    await expect(page).toHaveURL(/\/imposta-password$/)
    await expect(
      page.getByRole('heading', { name: 'Imposta la tua password', level: 1 }),
    ).toBeVisible()
    await shot(page, testInfo, 'forced-password')
    await expectNoA11yViolations(page)

    await page.goto('/spese')
    await expect(page).toHaveURL(/\/imposta-password\?next=%2Fspese$/)

    await page.getByLabel('Password temporanea').fill(password)
    await page.getByLabel('Nuova password', { exact: true }).fill('la-mia-password')
    await page.getByLabel('Conferma nuova password').fill('diversa-password')
    await page.getByRole('button', { name: 'Imposta password' }).click()
    await expect(page.getByText('Le due password non coincidono.')).toBeVisible()
    await page.getByLabel('Conferma nuova password').fill('la-mia-password')
    await page.getByRole('button', { name: 'Imposta password' }).click()

    await expect(page).toHaveURL(/\/spese$/)
    await expect(page.getByRole('heading', { name: 'Spese', level: 1 })).toBeVisible()
    // The new password works from now on, the temporary one does not.
    await signOut(page)
    await signInAs(page, 'giulia@palestra.it', password)
    await expect(page.getByRole('alert')).toHaveText('Email o password non corretti.')
    await signInAs(page, 'giulia@palestra.it', 'la-mia-password')
    await expect(page).toHaveURL(/\/panoramica$/)
  })

  test('a password reset forces the change again', async ({ page }, testInfo) => {
    await login(page, '/utenti')
    await openRowMenu(accountRow(page, 'Luca Ferri'), 'Luca Ferri')
    await page.getByRole('menuitem', { name: 'Reimposta password' }).click()
    const confirm = page.getByRole('alertdialog', {
      name: 'Reimpostare la password di Luca Ferri?',
    })
    await expect(confirm).toBeVisible()
    await shot(page, testInfo, 'admin-reset-confirm')
    await expectNoA11yViolations(page)
    await confirm.getByRole('button', { name: 'Reimposta password' }).click()
    const dialog = page.getByRole('dialog', { name: 'Password reimpostata' })
    const password = (await dialog.getByTestId('temporary-password').textContent()) ?? ''
    await closeTemporaryPassword(dialog)
    await expect(accountRow(page, 'Luca Ferri')).toContainText('Password temporanea')

    await signOut(page)
    await signInAs(page, 'luca@palestra.it', password)
    await expect(page).toHaveURL(/\/imposta-password$/)
    await page.getByLabel('Password temporanea').fill(password)
    await page.getByLabel('Nuova password', { exact: true }).fill('nuova-password-luca')
    await page.getByLabel('Conferma nuova password').fill('nuova-password-luca')
    await page.getByRole('button', { name: 'Imposta password' }).click()
    await expect(page).toHaveURL(/\/panoramica$/)
  })

  test('deactivates after a confirmation (access ends), then reactivates', async ({
    page,
  }, testInfo) => {
    await login(page, '/utenti')
    await openRowMenu(accountRow(page, 'Luca Ferri'), 'Luca Ferri')
    await page.getByRole('menuitem', { name: 'Disattiva' }).click()
    const confirm = page.getByRole('alertdialog', { name: 'Disattivare Luca Ferri?' })
    await expect(confirm).toContainText("perde subito l'accesso")
    await shot(page, testInfo, 'admin-deactivate-confirm')
    await expectNoA11yViolations(page)
    // Cancel leaves everything as it is.
    await confirm.getByRole('button', { name: 'Annulla' }).click()
    await expect(accountRow(page, 'Luca Ferri')).not.toContainText('Disattivato')

    await openRowMenu(accountRow(page, 'Luca Ferri'), 'Luca Ferri')
    await page.getByRole('menuitem', { name: 'Disattiva' }).click()
    await confirm.getByRole('button', { name: 'Disattiva utente' }).click()
    await expect(accountRow(page, 'Luca Ferri')).toContainText('Disattivato')

    await signOut(page)
    await signInAs(page, 'luca@palestra.it', 'qualunque')
    await expect(page.getByRole('alert')).toHaveText('Email o password non corretti.')

    await signInAs(page, 'paola@studio.it', 'demo1234')
    await expect(page).toHaveURL(/\/panoramica$/)
    await page.goto('/utenti')
    await openRowMenu(accountRow(page, 'Luca Ferri'), 'Luca Ferri')
    await page.getByRole('menuitem', { name: 'Riattiva' }).click()
    await expect(accountRow(page, 'Luca Ferri')).not.toContainText('Disattivato')
  })

  test('protects the admin’s own account', async ({ page }) => {
    await login(page, '/utenti')
    await openRowMenu(accountRow(page, 'Paola'), 'Paola')
    await expect(page.getByRole('menuitem', { name: 'Disattiva' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    await expect(page.getByRole('menuitem', { name: 'Reimposta password' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    await page.getByRole('menuitem', { name: 'Modifica' }).click()
    const sheet = page.getByRole('dialog', { name: 'Modifica utente' })
    await expect(sheet.getByLabel('Ruolo')).toBeDisabled()
    await expect(
      sheet.getByText('Non puoi togliere a te stesso il ruolo di amministratore.'),
    ).toBeVisible()
  })

  test('edits a user and reports a duplicated email on the field', async ({ page }) => {
    await login(page, '/utenti')
    await openRowMenu(accountRow(page, 'Luca Ferri'), 'Luca Ferri')
    await page.getByRole('menuitem', { name: 'Modifica' }).click()
    const sheet = page.getByRole('dialog', { name: 'Modifica utente' })
    await sheet.getByLabel('Email').fill('paola@studio.it')
    await sheet.getByRole('button', { name: 'Salva' }).click()
    await expect(sheet.getByText('Esiste già un utente con questa email.')).toBeVisible()
    await sheet.getByLabel('Email').fill('luca.ferri@palestra.it')
    await sheet.getByLabel('Nome', { exact: true }).fill('Luca F.')
    await pickOption(sheet.getByLabel('Ruolo'), { label: 'Amministratore' })
    await sheet.getByRole('button', { name: 'Salva' }).click()
    await expect(sheet).toBeHidden()
    await expect(accountRow(page, 'Luca F.')).toContainText('luca.ferri@palestra.it')
    await expect(accountRow(page, 'Luca F.')).toContainText('Amministratore')
  })
})

test.describe('Utenti e studi: studios', () => {
  test('lists active studios, creates one, deactivates and reactivates it', async ({
    page,
  }, testInfo) => {
    await login(page, '/utenti')
    await page.getByRole('radio', { name: 'Studi' }).click()
    const rows = page.getByTestId('studio-row')
    await expect(rows).toHaveCount(2)
    await shot(page, testInfo, 'admin-studios')
    await expectNoA11yViolations(page)

    await page.getByRole('button', { name: 'Nuovo studio' }).click()
    const sheet = page.getByRole('dialog', { name: 'Nuovo studio' })
    await sheet.getByRole('button', { name: 'Salva' }).click()
    await expect(sheet.getByText('Inserisci il nome dello studio.')).toBeVisible()
    await sheet.getByLabel('Nome dello studio').fill('Studio Sud')
    await sheet.getByRole('button', { name: 'Salva' }).click()
    await expect(sheet).toBeHidden()
    await expect(rows).toHaveCount(3)

    await openRowMenu(studioRow(page, 'Studio Sud'), 'Studio Sud')
    await page.getByRole('menuitem', { name: 'Disattiva' }).click()
    const confirm = page.getByRole('alertdialog', { name: 'Disattivare Studio Sud?' })
    await confirm.getByRole('button', { name: 'Disattiva studio' }).click()
    await expect(rows).toHaveCount(2)
    await page.getByRole('radio', { name: 'Disattivati' }).click()
    await expect(rows).toHaveCount(2)
    await openRowMenu(studioRow(page, 'Studio Sud'), 'Studio Sud')
    await page.getByRole('menuitem', { name: 'Riattiva' }).click()
    await expect(rows).toHaveCount(1)
  })

  test('the studio of the signed-in admin cannot be deactivated', async ({ page }) => {
    await login(page, '/utenti?scheda=studi')
    await openRowMenu(studioRow(page, 'Studio Paola'), 'Studio Paola')
    await expect(page.getByRole('menuitem', { name: 'Disattiva' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })
})
