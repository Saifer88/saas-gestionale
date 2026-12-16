import type { Page } from '@playwright/test'
import { expect, expectNoA11yViolations, expectOptions, isMobile, login, pickOption, shot, test, chooseClient } from './fixtures'

const rows = (page: Page) => page.getByTestId('package-row')
const row = (page: Page, name: string) => rows(page).filter({ hasText: name })
/** The open editor: vaul drawer on mobile, Radix dialog on desktop (both role=dialog). */
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name })

/** `+` opens the editor on "A lezioni"; the editor switches to "A tempo". */
async function openPurchase(page: Page, kind: 'Pacchetto a lezioni' | 'Pacchetto a tempo') {
  await page.getByRole('button', { name: 'Assegna pacchetto' }).first().click()
  const editor = sheet(page, 'Assegna pacchetto')
  await expect(editor).toBeVisible()
  if (kind === 'Pacchetto a tempo') await editor.getByRole('radio', { name: 'A tempo' }).click()
  return editor
}

async function pickClient(
  page: Page,
  editor: ReturnType<typeof sheet>,
  query: string,
  name: string,
) {
  await chooseClient(page, editor, query, new RegExp(name), 'Cliente attivo')
  await expect(editor.getByTestId('client-combobox-selected')).toContainText(name)
}

async function confirmPurchase(page: Page) {
  const confirm = page.getByRole('alertdialog', { name: 'Registrare il pacchetto da pagare?' })
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: 'Conferma pacchetto da pagare' }).click()
}

test.describe('pacchetti', () => {
  test('list: "Attivi" by default, then every package with residue and badges, axe', async ({
    page,
  }, testInfo) => {
    await login(page, '/pacchetti')
    await expect(page.getByRole('heading', { level: 1, name: 'Pacchetti' })).toBeVisible()
    if (!isMobile(testInfo)) {
      await expect(
        page.getByTestId('sidebar').getByRole('link', { name: 'Pacchetti' }),
      ).toHaveAttribute('aria-current', 'page')
    }
    const filters = page.getByRole('navigation', { name: 'Filtri dei pacchetti' })
    // "Attivi" is the default filter: exhausted and expired packages are hidden.
    await expect(filters.getByRole('link', { name: 'Attivi' })).toHaveAttribute('aria-current', 'page')
    await expect(rows(page)).toHaveCount(5)
    await expect(row(page, 'Andrea Bruno')).toHaveCount(0)
    await expect(row(page, 'Niccolò Zanardelli')).toHaveCount(0)
    await expect(page.getByText('5 pacchetti')).toBeVisible()

    await filters.getByRole('link', { name: 'Tutti' }).click()
    await expect(page).toHaveURL(/disponibili=0/)
    await expect(rows(page)).toHaveCount(7)
    await expect(row(page, 'Martina Rossi')).toContainText('6 lezioni rimaste su 10')
    await expect(row(page, 'Andrea Bruno')).toContainText('Esaurito')
    await expect(row(page, 'Niccolò Zanardelli')).toContainText('Scaduto')
    await expect(row(page, 'Niccolò Zanardelli')).toContainText('Posturale · archiviato')
    await expect(row(page, 'Giulia Esposito')).toContainText('A tempo')
    await shot(page, testInfo, 'packages-list')
    await expectNoA11yViolations(page)
  })

  test('purchase a LESSONS package: archived service not offered, confirmation, 10/10', async ({
    page,
  }, testInfo) => {
    await login(page, '/pacchetti?disponibili=0')
    await expect(rows(page)).toHaveCount(7)
    const editor = await openPurchase(page, 'Pacchetto a lezioni')
    await expect(page).toHaveURL(/pacchetto=new&tipo=lezioni/)

    // Swift messages before anything else.
    await editor.getByRole('button', { name: 'Registra' }).click()
    await expect(editor.getByText('Seleziona un cliente attivo.')).toBeVisible()
    await expect(editor.getByText('Seleziona un servizio.')).toBeVisible()

    await pickClient(page, editor, 'lorenzo', 'Lorenzo Ricci')
    const service = editor.getByLabel('Servizio')
    await expectOptions(service, ['Personal training', 'Pilates'])
    // Regression: inside the editor (mobile drawer, desktop dialog) the list opens right under
    // its field, left-aligned and at least as wide, not at the top-left of the viewport.
    // Measured before opening: while the list is open the rest of the page is aria-hidden.
    const field = await service.boundingBox()
    await service.click()
    const list = page.getByRole('listbox')
    await expect(list).toBeVisible()
    await page.waitForTimeout(250) // entry animation (zoom 0.97 → 1)
    const popup = await list.boundingBox()
    if (!field || !popup) throw new Error('not rendered')
    expect(popup.y).toBeGreaterThanOrEqual(field.y + field.height)
    expect(popup.y - (field.y + field.height)).toBeLessThanOrEqual(16)
    expect(Math.abs(popup.x - field.x)).toBeLessThanOrEqual(2)
    expect(popup.width).toBeGreaterThanOrEqual(field.width - 2)
    await shot(page, testInfo, 'package-editor-service-open')
    await page.keyboard.press('Escape')
    await expect(list).toBeHidden()
    await pickOption(service, { label: 'Personal training' })
    await expect(editor.getByLabel('Lezioni incluse')).toHaveValue('10')
    await editor.getByLabel('Prezzo totale del pacchetto (€)').fill('350')
    await shot(page, testInfo, 'package-editor')
    await expectNoA11yViolations(page)

    await editor.getByRole('button', { name: 'Registra' }).click()
    await confirmPurchase(page)
    await expect(editor).toBeHidden()
    await expect(rows(page)).toHaveCount(8)
    const created = row(page, 'Lorenzo Ricci')
    await expect(created).toContainText('10 lezioni rimaste su 10')
    await expect(created).toContainText('350,00')
    await expect(created).not.toContainText('Valido fino')
  })

  test('purchase a TIME package with the computed expiry', async ({ page }) => {
    await login(page, '/pacchetti?disponibili=0')
    await expect(rows(page)).toHaveCount(7)
    const editor = await openPurchase(page, 'Pacchetto a tempo')
    await expect(editor.getByRole('radio', { name: 'A tempo' })).toBeChecked()
    await expect(editor.getByLabel('Lezioni incluse')).toHaveCount(0)
    await pickClient(page, editor, 'chiara', 'Chiara Marino')
    await pickOption(editor.getByLabel('Servizio'), { label: 'Pilates' })
    await editor.getByRole('radio', { name: '6 mesi' }).click()
    // Start today + 6 months (clamped to the month end), formatted like the app.
    const expected = await page.evaluate(() => {
      const now = new Date()
      const target = new Date(now.getFullYear(), now.getMonth() + 6, 1)
      const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
      const day = new Date(target.getFullYear(), target.getMonth(), Math.min(now.getDate(), last))
      return new Intl.DateTimeFormat('it-IT', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(day)
    })
    await expect(editor.getByTestId('time-expiry')).toHaveText(expected)
    await editor.getByLabel('Prezzo totale del pacchetto (€)').fill('480')
    await editor.getByRole('button', { name: 'Registra' }).click()
    await confirmPurchase(page)
    await expect(editor).toBeHidden()
    const created = row(page, 'Chiara Marino')
    await expect(created).toContainText('A tempo')
    await expect(created).toContainText(`Valido fino al ${expected}`)
  })

  test('detail: uses and bookings, edit the price, delete disabled for a used package', async ({
    page,
  }, testInfo) => {
    await login(page, '/pacchetti')
    await row(page, 'Martina Rossi').click()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Pacchetto da 10 lezioni' }),
    ).toBeVisible()
    await expect(page.getByTestId('package-uses-list').getByTestId('package-session')).toHaveCount(
      4,
    )
    await expect(
      page.getByTestId('package-bookings-list').getByTestId('package-session'),
    ).toHaveCount(2)
    await expect(
      page.getByTestId('package-summary').getByRole('progressbar', { name: 'Lezioni utilizzate' }),
    ).toHaveAttribute('value', '4')
    await shot(page, testInfo, 'package-detail')
    await expectNoA11yViolations(page)

    await page.getByRole('button', { name: 'Modifica' }).click()
    const editor = sheet(page, 'Modifica pacchetto')
    await expect(editor).toBeVisible()
    await expect(editor.getByRole('button', { name: 'Elimina pacchetto' })).toBeDisabled()
    await expect(editor.getByText(/Non eliminabile: ha lezioni già utilizzate\./)).toBeVisible()
    const price = editor.getByLabel('Prezzo totale del pacchetto (€)')
    await expect(price).toHaveValue('400,00')
    await price.fill('380')
    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(editor).toBeHidden()
    await expect(page.getByTestId('package-summary')).toContainText('380,00')
    if (!isMobile(testInfo)) {
      await expect(row(page, 'Martina Rossi')).toContainText('380,00')
    }
  })

  test('unpaid package persists and toggling payment updates the customer balance', async ({ page }) => {
    await login(page, '/pacchetti')
    const editor = await openPurchase(page, 'Pacchetto a lezioni')
    await pickClient(page, editor, 'beatrice', 'Beatrice Lombardi')
    await pickOption(editor.getByLabel('Servizio'), { label: 'Personal training' })
    await expect(editor.getByRole('switch', { name: 'Pagato' })).not.toBeChecked()
    await editor.getByLabel('Prezzo totale del pacchetto (€)').fill('350')
    await editor.getByRole('button', { name: 'Registra' }).click()
    await confirmPurchase(page)
    await expect(editor).toBeHidden()
    const created = row(page, 'Beatrice Lombardi')
    await expect(created.getByText('Da pagare', { exact: true })).toBeVisible()
    await created.click()
    const toggle = page.getByRole('button', { name: 'Pagato: Beatrice Lombardi' })
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    const packageUrl = page.url()
    await page.reload()
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await page.getByRole('article').getByRole('link', { name: 'Beatrice Lombardi' }).click()
    await expect(page.getByTestId('client-balance')).toContainText('350,00')

    await page.goto('/panoramica')
    const due = page.getByTestId('overview-unpaid-row').filter({ hasText: 'Beatrice Lombardi' })
    await expect(due).toContainText(/350\s*€/)
    await due.getByRole('link', { name: /Gestisci pacchetti per Beatrice Lombardi/ }).click()
    await row(page, 'Beatrice Lombardi').click()
    await expect(page).toHaveURL(new RegExp(new URL(packageUrl).pathname))
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await page.reload()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('article').getByRole('link', { name: 'Beatrice Lombardi' }).click()
    await expect(page.getByTestId('client-balance')).toContainText('Saldo in pari')
    await page.goto('/panoramica')
    await expect(page.getByTestId('overview-unpaid')).toBeVisible()
    await expect(due).toHaveCount(0)
  })
})
