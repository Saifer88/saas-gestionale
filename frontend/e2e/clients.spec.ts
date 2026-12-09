import type { Page } from '@playwright/test'
import { expect, expectNoA11yViolations, expectSelectValue, isMobile, login, pickOption, shot, test } from './fixtures'

const rows = (page: Page) => page.getByTestId('client-row')
const row = (page: Page, name: string) => rows(page).filter({ hasText: name })

/** The open editor: vaul drawer on mobile, Radix dialog on desktop (both role=dialog). */
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name })

async function openClient(page: Page, name: string) {
  await row(page, name).click()
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
}

test.describe('clienti', () => {
  test('list: accent-insensitive search, filters, screenshot and axe', async ({
    page,
  }, testInfo) => {
    await login(page, '/clienti')
    await expect(rows(page)).toHaveCount(12)
    await expect(page.getByText('Clienti visualizzati: 12')).toBeVisible()
    await expect(row(page, 'Martina Rossi')).toContainText('Da saldare')
    await shot(page, testInfo, 'clients-list')
    await expectNoA11yViolations(page)

    const search = page.getByRole('searchbox', { name: 'Cerca clienti' })
    await search.fill('niccolo zanar')
    await expect(rows(page)).toHaveCount(1)
    await expect(rows(page).first()).toContainText('Niccolò Zanardelli')
    await search.fill('333 123')
    await expect(rows(page)).toHaveCount(1)
    await expect(rows(page).first()).toContainText('Martina Rossi')
    await page.getByRole('button', { name: 'Cancella ricerca' }).click()
    await expect(rows(page)).toHaveCount(12)

    await page.getByRole('radio', { name: 'Archiviati' }).click()
    await expect(page).toHaveURL(/\?filtro=archiviati$/)
    await expect(rows(page)).toHaveCount(2)
    await page.getByRole('radio', { name: 'Tutti' }).click()
    await expect(rows(page)).toHaveCount(14)
    await page.reload()
    await expect(page.getByRole('radio', { name: 'Tutti' })).toHaveAttribute('aria-checked', 'true')
    await expect(rows(page)).toHaveCount(14)
  })

  test('create: validation error first, duplicate warning, then save anyway', async ({
    page,
  }, testInfo) => {
    await login(page, '/clienti')
    await page.getByRole('button', { name: 'Nuovo cliente' }).click()
    await page.getByRole('menuitem', { name: 'Nuovo cliente' }).click()
    const editor = sheet(page, 'Nuovo cliente')
    await expect(editor).toBeVisible()
    await expect(page).toHaveURL(/\?editor=new$/)

    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(editor.getByText('Inserisci sia il nome sia il cognome.')).toBeVisible()

    await editor.getByLabel('Nome', { exact: true }).fill('Martina')
    await editor.getByLabel('Cognome').fill('Rossi')
    await editor.getByLabel('Telefono').fill('+39 320 000 1111')
    await pickOption(editor.getByLabel('Servizio preferito'), { label: 'Pilates' })
    await expectSelectValue(editor.getByLabel('Tariffa preferita'), '')
    await shot(page, testInfo, 'client-editor')

    await editor.getByRole('button', { name: 'Salva' }).click()
    const warning = page.getByRole('alertdialog', { name: 'Possibile cliente duplicato' })
    await expect(warning).toBeVisible()
    await warning.getByRole('button', { name: 'Salva comunque' }).click()

    await expect(page).toHaveURL(/\/clienti\/[0-9a-f-]{36}$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Martina Rossi' })).toBeVisible()
    await expect(page.getByText('Cliente creato')).toBeVisible()
    await expect(page.getByTestId('client-section-personal')).toContainText('+39 320 000 1111')
  })

  test('detail: sections, edit phone, add and edit an anamnesis version', async ({
    page,
  }, testInfo) => {
    await login(page, '/clienti')
    await openClient(page, 'Martina Rossi')
    await expect(page.getByTestId('client-status')).toHaveText('Cliente attivo')
    await expect(page.getByTestId('client-section-info')).toContainText('Personal training')
    await expect(page.getByTestId('client-balance')).toContainText('Da saldare')
    await shot(page, testInfo, 'client-detail')
    await expectNoA11yViolations(page)

    // Edit the phone.
    await page.getByRole('button', { name: 'Modifica' }).click()
    const editor = sheet(page, 'Modifica cliente')
    await expect(editor.getByLabel('Telefono')).toHaveValue('+39 333 123 4567')
    await editor.getByLabel('Telefono').fill('+39 333 999 0000')
    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(editor).toBeHidden()
    await expect(page.getByText('Modifiche salvate')).toBeVisible()
    await expect(page.getByTestId('client-section-personal')).toContainText('+39 333 999 0000')

    // New anamnesis version.
    const anamnesis = page.getByTestId('client-section-anamnesis')
    await expect(anamnesis.getByTestId('anamnesis-version')).toHaveCount(2)
    await anamnesis.getByRole('button', { name: 'Nuova anamnesi' }).click()
    let form = sheet(page, 'Anamnesi')
    await form.getByLabel('Titolo (facoltativo)').fill('Controllo estivo')
    await form.getByLabel('Altezza').fill('168')
    await form.getByRole('switch', { name: 'Fumi?' }).click()
    await form.getByRole('button', { name: 'Salva' }).click()
    await expect(form).toBeHidden()
    await expect(anamnesis.getByTestId('anamnesis-version')).toHaveCount(3)
    await expect(anamnesis.getByTestId('anamnesis-version').first()).toContainText(
      'Controllo estivo',
    )

    // Edit it.
    await anamnesis.getByRole('button', { name: /^Controllo estivo/ }).click()
    form = sheet(page, 'Anamnesi')
    await expect(form.getByLabel('Altezza')).toHaveValue('168')
    await expect(form.getByRole('switch', { name: 'Fumi?' })).toBeChecked()
    await form.getByLabel('Titolo (facoltativo)').fill('Controllo estivo 2')
    await form.getByRole('button', { name: 'Salva' }).click()
    await expect(form).toBeHidden()
    await expect(anamnesis.getByTestId('anamnesis-version')).toHaveCount(3)
    await expect(anamnesis).toContainText('Controllo estivo 2')
  })

  test('archive moves the client to Archiviati and restore brings it back', async ({
    page,
  }, testInfo) => {
    await login(page, '/clienti')
    await openClient(page, 'Andrea Bruno')
    await page.getByRole('button', { name: 'Archivia cliente' }).click()
    const confirm = page.getByRole('alertdialog', { name: 'Archiviare il cliente?' })
    await expect(confirm).toContainText('I dati e le note vengono conservati.')
    await confirm.getByRole('button', { name: 'Archivia' }).click()
    await expect(page.getByTestId('client-status')).toHaveText('Cliente archiviato')

    if (isMobile(testInfo)) {
      await page.getByRole('button', { name: 'Clienti' }).click()
      await expect(page).toHaveURL(/\/clienti$/)
    }
    await expect(row(page, 'Andrea Bruno')).toHaveCount(0)
    await page.getByRole('radio', { name: 'Archiviati' }).click()
    await expect(row(page, 'Andrea Bruno')).toContainText('Archiviato')

    await openClient(page, 'Andrea Bruno')
    await page.getByRole('button', { name: 'Riattiva cliente' }).click()
    await page
      .getByRole('alertdialog', { name: 'Riattivare il cliente?' })
      .getByRole('button', { name: 'Riattiva' })
      .click()
    await expect(page.getByTestId('client-status')).toHaveText('Cliente attivo')
    // The data is still there.
    await expect(page.getByTestId('client-section-personal')).toContainText('+39 328 111 2233')
  })

  test('detail quick actions: appointment and package with the client fixed', async ({
    page,
  }, testInfo) => {
    await login(page, '/clienti')
    await openClient(page, 'Martina Rossi')
    const actions = page.getByRole('group', { name: 'Azioni rapide' })
    await expect(actions).toBeVisible()
    await shot(page, testInfo, 'client-quick-actions')

    // Nuovo appuntamento: Martina fixed, the proposal fills her Personal package.
    await actions.getByRole('button', { name: 'Nuovo appuntamento' }).click()
    await expect(page).toHaveURL(/\/clienti\/[0-9a-f-]{36}\?appuntamento=new$/)
    const editor = sheet(page, 'Nuovo appuntamento')
    const chip = editor.getByTestId('client-combobox-selected')
    await expect(chip).toContainText('Martina Rossi')
    await expect(chip.getByRole('button', { name: /Cambia/ })).toHaveCount(0)
    await expectSelectValue(
      editor.getByLabel('Servizio', { exact: true }),
      '5e7a1c10-0000-4000-8000-000000000001',
    )
    await expectSelectValue(
      editor.getByLabel('Pacchetto in uso'),
      '9ac00000-0000-4000-8000-000000000002',
    )
    const day = await page.evaluate(() => {
      const date = new Date()
      date.setDate(date.getDate() + 10)
      const pad = (n: number) => String(n).padStart(2, '0')
      return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    })
    await editor.getByLabel('Data', { exact: true }).fill(day)
    await editor.getByLabel('Ora di inizio').fill('07:00')
    await shot(page, testInfo, 'client-quick-appointment')
    await expectNoA11yViolations(page)
    // Provisional never blocks (the day may fall on the seed's all-day "Ferie").
    await editor.getByRole('button', { name: 'Provvisorio' }).click()
    await expect(editor).toBeHidden()
    await expect(page.getByText('Appuntamento salvato')).toBeVisible()
    await page.getByRole('button', { name: 'Apri in agenda' }).click()
    await expect(page).toHaveURL(
      new RegExp(`/agenda\\?vista=giorno&data=${day}&sessione=[0-9a-f-]{36}$`),
    )
    const detail = page.getByRole('dialog', { name: 'Personal training' })
    await expect(detail.getByTestId('session-status')).toHaveText('Provvisorio')
    await expect(detail).toContainText('Martina Rossi')

    // Nuovo pacchetto: back on the client, Martina fixed.
    await page.goto('/clienti/c1e00000-0000-4000-8000-000000000001')
    await page.getByRole('button', { name: 'Nuovo pacchetto' }).click()
    await expect(page).toHaveURL(/\?pacchetto=new$/)
    const purchase = sheet(page, 'Assegna pacchetto')
    await expect(purchase.getByTestId('client-combobox-selected')).toContainText('Martina Rossi')
    await expect(
      purchase.getByTestId('client-combobox-selected').getByRole('button', { name: /Cambia/ }),
    ).toHaveCount(0)
    await pickOption(purchase.getByLabel('Servizio', { exact: true }), { label: 'Pilates' })
    await purchase.getByLabel('Prezzo totale del pacchetto (€)').fill('120')
    await shot(page, testInfo, 'client-quick-package')
    await expectNoA11yViolations(page)
    await purchase.getByRole('button', { name: 'Registra' }).click()
    await page
      .getByRole('alertdialog', { name: 'Registrare il pacchetto da pagare?' })
      .getByRole('button', { name: 'Conferma pacchetto da pagare' })
      .click()
    await expect(purchase).toBeHidden()
    await expect(page.getByText('Pacchetto registrato')).toBeVisible()
    await page.getByRole('button', { name: 'Apri pacchetto' }).click()
    await expect(page).toHaveURL(/\/pacchetti\/[0-9a-f-]{36}$/)
    await expect(
      page.getByRole('heading', { level: 1, name: 'Pacchetto da 10 lezioni' }),
    ).toBeVisible()
    await expect(page.getByTestId('package-summary')).toContainText('10 lezioni rimaste su 10')
  })

  test('detail account links: Pacchetti e utilizzi and Storico appuntamenti', async ({
    page,
  }, testInfo) => {
    await login(page, '/clienti')
    await openClient(page, 'Lorenzo Ricci')
    const balance = page.getByTestId('client-section-balance')

    await balance.getByRole('link', { name: 'Pacchetti e utilizzi' }).click()
    await expect(page).toHaveURL(/\/pacchetti\?cliente=c1e00000-0000-4000-8000-000000000004$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Pacchetti' })).toBeVisible()
    await page.goBack()
    await expect(page.getByRole('heading', { level: 1, name: 'Lorenzo Ricci' })).toBeVisible()

    await balance.getByRole('link', { name: 'Storico appuntamenti' }).click()
    await expect(page).toHaveURL(/\/clienti\/c1e00000-0000-4000-8000-000000000004\/appuntamenti$/)
    await expect(
      page.getByRole('heading', { level: 1, name: 'Storico appuntamenti' }),
    ).toBeVisible()
    const sessionRows = page.getByTestId('client-session')
    await expect(sessionRows).toHaveCount(2)
    await expect(sessionRows.first()).toContainText('Provvisorio')
    await expect(sessionRows.nth(1)).toContainText('Programmata')
    await expect(sessionRows.nth(1)).toContainText('Sovrapposizione da verificare')
    if (!isMobile(testInfo)) {
      await expect(row(page, 'Lorenzo Ricci')).toHaveAttribute('aria-current', 'page')
    }
    await shot(page, testInfo, 'client-sessions')
    await expectNoA11yViolations(page)

    await pickOption(page.getByLabel('Stato'), { label: 'Completata' })
    await expect(page).toHaveURL(/\?stato=COMPLETED$/)
    await expect(page.getByRole('heading', { name: 'Nessun appuntamento' })).toBeVisible()
    await page.getByRole('button', { name: 'Mostra tutti gli stati' }).click()
    await expect(sessionRows).toHaveCount(2)

    await sessionRows.first().click()
    await expect(page).toHaveURL(/\/agenda\?vista=giorno&data=\d{4}-\d{2}-\d{2}&sessione=/)
    await expect(
      page.getByRole('dialog', { name: 'Personal training' }).getByTestId('session-status'),
    ).toHaveText('Provvisorio')
  })

  test('desktop: selecting a client keeps the list visible', async ({ page }, testInfo) => {
    test.skip(isMobile(testInfo), 'desktop split view only')
    await login(page, '/clienti')
    await expect(page.getByText('Seleziona un cliente')).toBeVisible()
    await openClient(page, 'Giulia Esposito')
    await expect(rows(page)).toHaveCount(12)
    await expect(row(page, 'Giulia Esposito')).toHaveAttribute('aria-current', 'page')
    await openClient(page, 'Lorenzo Ricci')
    await expect(row(page, 'Lorenzo Ricci')).toHaveAttribute('aria-current', 'page')
    await expect(page.getByTestId('client-balance')).toContainText('Credito cliente')
  })

  test('mobile: back closes the editor drawer, then returns to the list', async ({
    page,
  }, testInfo) => {
    test.skip(!isMobile(testInfo), 'mobile pages only')
    await login(page, '/clienti')
    await openClient(page, 'Martina Rossi')
    await expect(page.getByTestId('client-row')).toHaveCount(0)
    await page.getByRole('button', { name: 'Modifica' }).click()
    const editor = sheet(page, 'Modifica cliente')
    await expect(editor).toBeVisible()
    await page.goBack()
    await expect(editor).toBeHidden()
    await expect(page).toHaveURL(/\/clienti\/[0-9a-f-]{36}$/)
    await page.goBack()
    await expect(page).toHaveURL(/\/clienti$/)
    await expect(rows(page)).toHaveCount(12)
  })
})
