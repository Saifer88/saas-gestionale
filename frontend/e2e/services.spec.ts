import type { Page } from '@playwright/test'
import { expect, expectNoA11yViolations, isMobile, login, shot, test } from './fixtures'

const cards = (page: Page) => page.getByTestId('service-card')
const card = (page: Page, name: string) =>
  cards(page).filter({ has: page.getByRole('heading', { name, exact: true }) })
/** The open editor: vaul drawer on mobile, Radix dialog on desktop (both role=dialog). */
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name })

test.describe('servizi', () => {
  test('list: cards, rates, archived switch, screenshot and axe', async ({ page }, testInfo) => {
    await login(page, '/servizi')
    await expect(page.getByRole('heading', { level: 1, name: 'Servizi e tariffe' })).toBeVisible()
    // Mobile: Servizi is reached through "Altro", which stays the current tab.
    const current = isMobile(testInfo)
      ? page.getByTestId('bottom-tab-bar').getByRole('link', { name: 'Altro' })
      : page.getByTestId('sidebar').getByRole('link', { name: 'Servizi' })
    await expect(current).toHaveAttribute('aria-current', 'page')
    await expect(cards(page)).toHaveCount(2)
    await expect(card(page, 'Pilates')).toContainText('50 minuti · tariffe per persona')
    await expect(card(page, 'Pilates')).toContainText('15,00 €')
    await expect(card(page, 'Pilates')).not.toContainText('Promo lancio')
    await expect(card(page, 'Personal training')).toContainText('· 45 min')
    await shot(page, testInfo, 'services-list')
    await expectNoA11yViolations(page)

    await page.getByRole('switch', { name: 'Mostra anche i servizi archiviati' }).click()
    await expect(page).toHaveURL(/archiviati=1/)
    await expect(cards(page)).toHaveCount(3)
    await expect(card(page, 'Posturale')).toContainText('Archiviato')
    await page.getByRole('searchbox', { name: 'Cerca servizi' }).fill('postu')
    await expect(cards(page)).toHaveCount(1)
  })

  test('create a service with two rates; back closes the editor', async ({ page }, testInfo) => {
    await login(page, '/servizi')
    await expect(cards(page)).toHaveCount(2)
    await page.getByRole('button', { name: 'Nuovo servizio' }).first().click()
    const editor = sheet(page, 'Nuovo servizio')
    await expect(editor).toBeVisible()
    await expect(page).toHaveURL(/\?servizio=new$/)

    // Swift messages first.
    const first = editor.getByRole('group', { name: 'Tariffa 1' })
    await first.getByLabel('Prezzo per persona (€)').fill('1.250,00')
    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(editor.getByText('Inserire il nome del servizio.')).toBeVisible()
    await expect(
      editor.getByText(
        'Importo non valido: usare al massimo due decimali, senza separatori delle migliaia.',
      ),
    ).toBeVisible()

    await editor.getByLabel('Nome', { exact: true }).fill('Functional training')
    await editor.getByRole('button', { name: 'Riduci di 5 minuti' }).first().click()
    await expect(editor.getByLabel('Durata (minuti)')).toHaveValue('55')
    await first.getByLabel('Prezzo per persona (€)').fill('30')
    await editor.getByRole('button', { name: 'Aggiungi tariffa' }).click()
    const second = editor.getByRole('group', { name: 'Tariffa 2' })
    await expect(second.getByLabel('Nome tariffa')).toBeFocused()
    await second.getByLabel('Nome tariffa').fill('Coppia')
    await second.getByLabel('Prezzo per persona (€)').fill('22,50')
    await second.getByLabel('Durata lezione (minuti)').fill('45')
    await second.getByLabel('Durata lezione (minuti)').press('Enter')
    await shot(page, testInfo, 'service-editor')
    await expectNoA11yViolations(page)
    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(editor).toBeHidden()
    await expect(page).toHaveURL(/\/servizi$/)
    const created = card(page, 'Functional training')
    await expect(created).toContainText('55 minuti · tariffe per persona')
    await expect(created).toContainText('30,00 €')
    await expect(created).toContainText('Coppia · 45 min')
    await expect(created).toContainText('22,50 €')

    // The browser back closes an open editor.
    await created.getByRole('button', { name: 'Functional training' }).click()
    await expect(sheet(page, 'Modifica servizio')).toBeVisible()
    await page.goBack()
    await expect(sheet(page, 'Modifica servizio')).toBeHidden()
    await expect(page).toHaveURL(/\/servizi$/)
  })

  test('edit: change a price, remove (archive) and restore rates', async ({ page }) => {
    await login(page, '/servizi')
    await card(page, 'Pilates').getByRole('button', { name: 'Pilates' }).click()
    const editor = sheet(page, 'Modifica servizio')
    await expect(editor).toBeVisible()
    await expect(editor.getByTestId('archived-rate')).toHaveCount(1)
    const first = editor.getByRole('group', { name: 'Tariffa 1' })
    await expect(first.getByText('Predefinita')).toBeVisible()
    await first.getByLabel('Prezzo per persona (€)').fill('16')
    await editor
      .getByRole('group', { name: 'Tariffa 2' })
      .getByRole('button', { name: 'Rimuovi tariffa' })
      .click()
    await expect(editor.getByTestId('archived-rate')).toHaveCount(2)
    await editor.getByRole('button', { name: 'Ripristina la tariffa Promo lancio' }).click()
    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(editor).toBeHidden()
    const pilates = card(page, 'Pilates')
    await expect(pilates).toContainText('16,00 €')
    await expect(pilates).toContainText('Promo lancio')
    await expect(pilates).not.toContainText('Individuale')
  })

  test('archive with undo, then restore from the archive', async ({ page }) => {
    await login(page, '/servizi')
    await expect(cards(page)).toHaveCount(2)
    await card(page, 'Personal training').getByRole('button', { name: 'Personal training' }).click()
    const editor = sheet(page, 'Modifica servizio')
    await editor.getByRole('button', { name: 'Archivia servizio' }).click()
    await expect(editor).toBeHidden()
    await expect(page.getByText('Servizio archiviato')).toBeVisible()
    await expect(cards(page)).toHaveCount(1)
    await page.getByRole('button', { name: 'Annulla' }).click()
    await expect(cards(page)).toHaveCount(2)

    await page.getByRole('switch', { name: 'Mostra anche i servizi archiviati' }).click()
    await card(page, 'Posturale').getByRole('button', { name: 'Posturale' }).click()
    const archived = sheet(page, 'Modifica servizio')
    await expect(archived.getByTestId('service-archived-banner')).toBeVisible()
    await archived.getByRole('button', { name: 'Ripristina servizio' }).click()
    await expect(archived.getByTestId('service-archived-banner')).toBeHidden()
    await archived.getByRole('button', { name: 'Annulla' }).click()
    await expect(archived).toBeHidden()
    await expect(card(page, 'Posturale')).not.toContainText('Archiviato')
  })
})
