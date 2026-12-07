import { expect, pickOption, test } from '../fixtures'
import { bootstrap } from './account'

test('completare una lezione lascia una lezione residua anche dopo il reload', async ({
  page,
  request,
}) => {
  await page.goto('/login?next=%2Fpacchetti')
  await page.getByLabel('Email').fill(bootstrap.email)
  await page.getByLabel('Password', { exact: true }).fill(bootstrap.password)
  await page.getByRole('button', { name: 'Accedi', exact: true }).click()
  await page.getByLabel('Password temporanea').fill(bootstrap.password)
  await page.getByLabel('Nuova password', { exact: true }).fill('smoke-new-pass')
  await page.getByLabel('Conferma nuova password').fill('smoke-new-pass')
  const changed = page.waitForResponse('**/api/auth/change-password')
  await page.getByRole('button', { name: 'Imposta password' }).click()
  const { accessToken } = (await (await changed).json()) as { accessToken: string }
  await expect(page).toHaveURL(/\/pacchetti$/)

  async function create(path: string, data: object) {
    const response = await request.post(`/api/${path}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      data,
    })
    await expect(response).toBeOK()
    return ((await response.json()) as { id: string }).id
  }
  const clientId = await create('clients', { firstName: 'Ada', lastName: 'Smoke' })
  const serviceId = await create('services', { name: 'Pilates smoke', durationMinutes: 60 })
  // Reload the catalog after seeding it via the API rather than through unrelated editors.
  await page.reload()
  await page.getByRole('button', { name: 'Assegna pacchetto' }).first().click()
  await page.getByRole('menuitem', { name: 'Pacchetto a lezioni' }).click()
  const editor = page.getByRole('dialog', { name: 'Assegna pacchetto' })
  await editor.getByRole('combobox', { name: 'Cliente attivo' }).fill('Smoke')
  await page.getByRole('option', { name: /Ada Smoke/ }).click()
  await pickOption(editor.getByLabel('Servizio'), { label: 'Pilates smoke' })
  await editor.getByLabel('Lezioni incluse').fill('2')
  await editor.getByLabel('Prezzo totale del pacchetto (€)').fill('50')
  await editor.getByRole('button', { name: 'Registra' }).click()
  const purchase = page.waitForResponse(
    (r) => r.url().endsWith('/api/packages') && r.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Conferma pacchetto da pagare' }).click()
  const created = await purchase
  expect(created.status()).toBe(201)
  const { id: packageId } = (await created.json()) as { id: string }
  const row = page.getByTestId('package-row').filter({ hasText: 'Ada Smoke' })
  await expect(row).toContainText('2 lezioni rimaste su 2')
  await expect(row).toContainText('Pacchetto da pagare')

  const day = '2031-02-03' // Monday: visible even when the agenda hides weekends.
  const sessionId = await create('agenda/sessions', {
    startDate: `${day}T10:00:00`,
    durationMinutes: 60,
    serviceId,
    status: 'PLANNED',
    participants: [
      { clientId, packageId, priceCents: 0, paymentMethod: 'CASH', paid: false, black: false },
    ],
  })
  await page.goto(`/agenda?vista=giorno&data=${day}`)
  await page.locator(`[data-testid="session-block"][data-session-id="${sessionId}"]`).click()
  const detail = page.getByRole('dialog', { name: 'Pilates smoke' })
  await detail.getByRole('button', { name: 'Segna come completata' }).click()
  await page.getByRole('button', { name: 'Completa lezione' }).click()
  await expect(detail.getByTestId('session-status')).toHaveText('Completata')
  await page.goto('/pacchetti')
  await expect(row).toContainText('1 lezione rimasta su 2')
  await page.reload()
  await expect(row).toContainText('1 lezione rimasta su 2')
  await expect(row).toContainText('Pacchetto da pagare')
})
