import type { Locator, Page } from '@playwright/test'
import { expect, expectNoA11yViolations, login, shot, test } from './fixtures'

const rows = (page: Page) => page.getByTestId('expense-row')
const row = (page: Page, name: string) => rows(page).filter({ hasText: name })
/** The open editor: vaul drawer on mobile, Radix dialog on desktop (both role=dialog). */
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name })

/** Summary totals are whole euros: `"1.250 €"` → 1250. */
async function euros(locator: Locator): Promise<number> {
  const text = (await locator.locator('dd').textContent()) ?? ''
  return Number(text.replace(/[^\d]/g, ''))
}

async function totals(page: Page) {
  return {
    businessMonth: await euros(page.getByTestId('expense-totals-business-month')),
    businessYear: await euros(page.getByTestId('expense-totals-business-year')),
    personalMonth: await euros(page.getByTestId('expense-totals-personal-month')),
    personalYear: await euros(page.getByTestId('expense-totals-personal-year')),
  }
}

async function addExpense(
  page: Page,
  {
    name,
    amount,
    recurring = false,
    personal = false,
    start,
    endDate,
  }: {
    name: string
    amount: string
    recurring?: boolean
    personal?: boolean
    /** `YYYY-MM-DD` start ("Attiva dal" / "Data spesa"); default today. */
    start?: string
    /** Recurring only: `YYYY-MM-DD` end ("Fino al"); default "Mai". */
    endDate?: string
  },
) {
  await page.getByRole('button', { name: 'Nuova spesa' }).click()
  const editor = sheet(page, 'Nuova spesa')
  await expect(editor).toBeVisible()
  await editor.getByLabel('Nome della spesa').fill(name)
  await editor.getByLabel('Importo (€)').fill(amount)
  if (recurring) await editor.getByRole('radio', { name: 'Ricorrente mensile' }).click()
  if (start) await editor.getByLabel(recurring ? 'Attiva dal' : 'Data spesa').fill(start)
  if (recurring && endDate) {
    await editor.getByRole('radio', { name: 'Fino al' }).click()
    await editor.getByLabel('Data di fine').fill(endDate)
  }
  if (personal) await editor.getByRole('radio', { name: 'Personali' }).click()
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
    await expect(oneTime.getByTestId('expense-row')).toHaveCount(14)
    await expect(row(page, 'Affitto studio')).toContainText('Dal ')
    await expect(page.getByTestId('expense-totals-business')).toContainText('Spese attività')
    await expect(page.getByTestId('expense-totals-personal')).toContainText('Spese personali')

    const fee = row(page, 'Commissione Carta · pacchetto').filter({ hasText: '5,70' })
    await expect(fee).toContainText('Commissione automatica')
    await expect(fee.getByRole('button')).toHaveCount(0)

    await shot(page, testInfo, 'expenses-list')
    await expectNoA11yViolations(page)
  })

  test('create one-time, recurring and personal: totals change', async ({ page }, testInfo) => {
    await login(page, '/spese')
    await expect(rows(page)).toHaveCount(17)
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
    // Whole euros: the summary rounds to the euro, so the deltas below stay exact.
    await editor.getByLabel('Importo (€)').fill('12')
    await shot(page, testInfo, 'expense-editor')
    await expectNoA11yViolations(page)
    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(editor).toBeHidden()
    await expect(row(page, 'Cancelleria')).toContainText('12,00')

    await addExpense(page, { name: 'Noleggio attrezzi', amount: '20', recurring: true })
    await expect(
      page.getByRole('region', { name: 'Ricorrenti mensili' }).getByTestId('expense-row'),
    ).toHaveCount(4)
    await addExpense(page, { name: 'Pranzo di lavoro', amount: '8', personal: true })

    await expect
      .poll(() => totals(page))
      .toEqual({
        businessMonth: before.businessMonth + 12 + 20,
        businessYear: before.businessYear + 12 + 20,
        personalMonth: before.personalMonth + 8,
        personalYear: before.personalYear + 8,
      })
  })

  test('recurring with an end date: stops counting after it; back to "Mai"', async ({ page }) => {
    await login(page, '/spese')
    await expect(rows(page)).toHaveCount(17)
    const before = await totals(page)
    // Previous month only: first and last day of last month (browser time zone).
    const [start, end] = await page.evaluate(() => {
      const now = new Date()
      const pad = (n: number) => String(n).padStart(2, '0')
      const fmt = (d: Date) =>
        `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
      return [
        fmt(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        fmt(new Date(now.getFullYear(), now.getMonth(), 0)),
      ]
    })
    const editorOf = () => sheet(page, 'Nuova spesa')
    await page.getByRole('button', { name: 'Nuova spesa' }).click()
    await editorOf().getByRole('radio', { name: 'Ricorrente mensile' }).click()
    await expect(editorOf().getByRole('radio', { name: 'Mai' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    // End before start is refused.
    await editorOf().getByLabel('Nome della spesa').fill('Licenza scaduta')
    await editorOf().getByLabel('Importo (€)').fill('10')
    await editorOf().getByLabel('Attiva dal').fill(start)
    await editorOf().getByRole('radio', { name: 'Fino al' }).click()
    await editorOf().getByLabel('Data di fine').fill('2000-01-01')
    await editorOf().getByRole('button', { name: 'Salva' }).click()
    await expect(
      editorOf().getByText('La data di fine non può essere precedente alla data di inizio.'),
    ).toBeVisible()
    await editorOf().getByLabel('Data di fine').fill(end)
    await editorOf().getByRole('button', { name: 'Salva' }).click()
    await expect(editorOf()).toBeHidden()
    await expect(row(page, 'Licenza scaduta')).toContainText(/Dal .* al /)
    // Ended last month: nothing this month.
    await expect.poll(async () => (await totals(page)).businessMonth).toBe(before.businessMonth)

    await row(page, 'Licenza scaduta').getByRole('button').first().click()
    const editor = sheet(page, 'Spesa')
    await expect(editor.getByLabel('Data di fine')).toHaveValue(end)
    await editor.getByRole('radio', { name: 'Mai' }).click()
    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(editor).toBeHidden()
    await expect(row(page, 'Licenza scaduta')).not.toContainText(/ al \d/)
    // "Mai": counted up to the current month again.
    await expect
      .poll(async () => (await totals(page)).businessMonth)
      .toBe(before.businessMonth + 10)
  })

  test('a new-expense sheet stays whole when the keyboard shrinks the screen', async ({
    page,
  }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith('mobile'), 'phones only: the circle reveal')
    await login(page, '/spese')
    await page.getByRole('button', { name: 'Nuova spesa' }).click()
    const editor = page.getByTestId('sheet-reveal')
    await expect(editor).toBeVisible()
    await expect
      .poll(() => editor.evaluate((el) => el.getAnimations().length))
      .toBe(0)
    // Once open no clip is kept: a kept circle(150vmax) shrank with the keyboard.
    expect(await editor.evaluate((el) => getComputedStyle(el).clipPath)).toBe('none')
    await editor.getByLabel('Importo (€)').focus()
    const size = page.viewportSize()!
    await page.setViewportSize({ width: size.width, height: Math.round(size.height / 2) })
    const corner = await page.evaluate(() => {
      const hit = document.elementFromPoint(4, 4)
      return !!hit?.closest('[data-testid="sheet-reveal"]')
    })
    expect(corner).toBe(true)
    await expect(editor.getByRole('button', { name: 'Annulla' })).toBeInViewport()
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
    await expect(rows(page)).toHaveCount(17)
    await row(page, 'Detersivi e igienizzanti').getByRole('button').first().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Elimina spesa' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.getByText('Spesa eliminata')).toBeVisible()
    await expect(row(page, 'Detersivi e igienizzanti')).toHaveCount(0)
    await expect(rows(page)).toHaveCount(16)
    await page.getByRole('button', { name: 'Annulla' }).click()
    await expect(row(page, 'Detersivi e igienizzanti')).toHaveCount(1)
    await expect(rows(page)).toHaveCount(17)
  })
})
