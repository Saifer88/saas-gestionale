import type { Locator, Page } from '@playwright/test'
import { expect, expectNoA11yViolations, login, shot, test } from './fixtures'

const rows = (page: Page) => page.getByTestId('expense-row')
const row = (page: Page, name: string) => rows(page).filter({ hasText: name })
/** The open editor: vaul drawer on mobile, Radix dialog on desktop (both role=dialog). */
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name })

/** `"1.250,00 €"` → 125000. */
async function cents(locator: Locator): Promise<number> {
  const text = (await locator.locator('dd').textContent()) ?? ''
  const digits = text.replace(/[^\d,]/g, '').replace(',', '')
  return Number(digits)
}

async function totals(page: Page) {
  return {
    businessMonth: await cents(page.getByTestId('expense-totals-business-month')),
    businessYear: await cents(page.getByTestId('expense-totals-business-year')),
    personalMonth: await cents(page.getByTestId('expense-totals-personal-month')),
    personalYear: await cents(page.getByTestId('expense-totals-personal-year')),
  }
}

async function addExpense(
  page: Page,
  {
    name,
    amount,
    recurring = false,
    personal = false,
  }: {
    name: string
    amount: string
    recurring?: boolean
    personal?: boolean
  },
) {
  await page.getByRole('button', { name: 'Nuova spesa' }).click()
  const editor = sheet(page, 'Nuova spesa')
  await expect(editor).toBeVisible()
  await editor.getByLabel('Nome della spesa').fill(name)
  await editor.getByLabel('Importo (€)').fill(amount)
  if (recurring) await editor.getByRole('radio', { name: 'Ricorrente mensile' }).click()
  if (personal) await editor.getByRole('switch', { name: 'Spesa personale' }).click()
  await editor.getByRole('button', { name: 'Salva' }).click()
  await expect(editor).toBeHidden()
  await expect(row(page, name)).toBeVisible()
}

test.describe('spese', () => {
  test('list: sections, totals, read-only fee row, screenshot and axe', async ({
    page,
  }, testInfo) => {
    await login(page, '/spese')
    await expect(page.getByRole('heading', { level: 1, name: 'Spese' })).toBeVisible()
    const recurring = page.getByRole('region', { name: 'Ricorrenti mensili' })
    const oneTime = page.getByRole('region', { name: 'Una tantum' })
    await expect(recurring.getByTestId('expense-row')).toHaveCount(3)
    await expect(oneTime.getByTestId('expense-row')).toHaveCount(13)
    await expect(row(page, 'Affitto studio')).toContainText('Dal ')
    await expect(page.getByTestId('expense-totals-business')).toContainText('Spese attività')
    await expect(page.getByTestId('expense-totals-personal')).toContainText('Spese personali')

    const fee = row(page, 'Commissione pagamento con carta')
    await expect(fee).toContainText('Commissione automatica')
    await expect(fee.getByRole('button')).toHaveCount(0)

    await shot(page, testInfo, 'expenses-list')
    await expectNoA11yViolations(page)
  })

  test('create one-time, recurring and personal: totals change', async ({ page }, testInfo) => {
    await login(page, '/spese')
    await expect(rows(page)).toHaveCount(16)
    const before = await totals(page)

    // Invalid amount first (Swift Money.parse message), then a valid one.
    await page.getByRole('button', { name: 'Nuova spesa' }).click()
    const editor = sheet(page, 'Nuova spesa')
    await expect(page).toHaveURL(/\?spesa=new$/)
    await editor.getByLabel('Nome della spesa').fill('Cancelleria')
    await editor.getByLabel('Importo (€)').fill('1.250,00')
    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(
      editor.getByText(
        'Importo non valido: usare al massimo due decimali, senza separatori delle migliaia.',
      ),
    ).toBeVisible()
    await editor.getByLabel('Importo (€)').fill('12,50')
    await shot(page, testInfo, 'expense-editor')
    await expectNoA11yViolations(page)
    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(editor).toBeHidden()
    await expect(row(page, 'Cancelleria')).toContainText('12,50')

    await addExpense(page, { name: 'Noleggio attrezzi', amount: '20', recurring: true })
    await expect(
      page.getByRole('region', { name: 'Ricorrenti mensili' }).getByTestId('expense-row'),
    ).toHaveCount(4)
    await addExpense(page, { name: 'Pranzo di lavoro', amount: '8', personal: true })

    await expect
      .poll(() => totals(page))
      .toEqual({
        businessMonth: before.businessMonth + 1250 + 2000,
        businessYear: before.businessYear + 1250 + 2000,
        personalMonth: before.personalMonth + 800,
        personalYear: before.personalYear + 800,
      })
  })

  test('edit an expense', async ({ page }) => {
    await login(page, '/spese')
    await row(page, 'Tappetini pilates').getByRole('button').first().click()
    const editor = sheet(page, 'Spesa')
    await expect(editor).toBeVisible()
    await expect(editor.getByLabel('Nome della spesa')).toHaveValue('Tappetini pilates')
    await expect(editor.getByLabel('Importo (€)')).toHaveValue('189,90')
    await editor.getByLabel('Importo (€)').fill('200')
    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(editor).toBeHidden()
    await expect(row(page, 'Tappetini pilates')).toContainText('200,00')
    await expect(page).toHaveURL(/\/spese$/)
  })

  test('delete with undo', async ({ page }) => {
    await login(page, '/spese')
    await expect(rows(page)).toHaveCount(16)
    await row(page, 'Detersivi e igienizzanti')
      .getByRole('button', { name: 'Elimina spesa' })
      .click()
    await expect(page.getByText('Spesa eliminata')).toBeVisible()
    await expect(row(page, 'Detersivi e igienizzanti')).toHaveCount(0)
    await expect(rows(page)).toHaveCount(15)
    await page.getByRole('button', { name: 'Annulla' }).click()
    await expect(row(page, 'Detersivi e igienizzanti')).toHaveCount(1)
    await expect(rows(page)).toHaveCount(16)
  })
})
