import type { Page } from '@playwright/test'
import { expect, expectNoA11yViolations, expectSelectValue, isMobile, login, pickOption, shot, test } from './fixtures'

/** Seed ids (src/mocks/seed.ts `seedIds`). */
const ids = {
  giuliaPackage: '9ac00000-0000-4000-8000-000000000003',
}

const rows = (page: Page) => page.getByTestId('course-row')
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name })

/**
 * Back to the course list through its detail back button or the mobile navigation drawer.
 */
async function openCourses(page: Page, mobile: boolean) {
  if (mobile) {
    const back = page.getByRole('button', { name: 'Corsi' })
    if (await back.isVisible()) {
      await back.click()
    } else {
      await page.getByTestId('more-nav-button').click()
      await page.getByTestId('mobile-navigation').getByRole('link', { name: 'Corsi' }).click()
    }
  } else {
    await page.getByTestId('sidebar').getByRole('link', { name: 'Corsi' }).click()
  }
}
test.describe('corsi', () => {
  test('list and detail: schedule, enrollments, next lessons; screenshots and axe', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo)
    await login(page, '/corsi')
    await expect(page.getByRole('heading', { level: 1, name: 'Corsi' })).toBeVisible()
    if (!mobile) {
      await expect(
        page.getByTestId('sidebar').getByRole('link', { name: 'Corsi' }),
      ).toHaveAttribute('aria-current', 'page')
    }
    await expect(rows(page)).toHaveCount(1)
    const pilates = rows(page).filter({ hasText: 'Pilates di gruppo' })
    await expect(pilates).toContainText('Martedì · 19:00 · 60 min')
    await expect(pilates).toContainText('2/8 iscritti')
    await shot(page, testInfo, 'courses-list')
    await expectNoA11yViolations(page)

    await pilates.click()
    await expect(page.getByRole('heading', { level: 1, name: 'Pilates di gruppo' })).toBeVisible()
    const participants = page.getByTestId('course-participants')
    await expect(participants.getByRole('link', { name: 'Giulia Esposito' })).toBeVisible()
    await expect(participants.getByText(/^A tempo · fino al /)).toHaveCount(2)
    await expect(page.getByTestId('course-lesson').first()).toBeVisible()
    await shot(page, testInfo, 'course-detail')
    await expectNoA11yViolations(page)
  })

  test('create, enroll Giulia (TIME preselected), generate, agenda, unenroll, deactivate', async ({
    page,
  }, testInfo) => {
    const mobile = isMobile(testInfo)
    await login(page, '/corsi')
    await expect(rows(page)).toHaveCount(1)

    // Editor: plan messages, then a Friday 07:00 Pilates course.
    await page.getByRole('button', { name: 'Nuovo corso' }).first().click()
    const editor = sheet(page, 'Nuovo corso')
    await expect(editor).toBeVisible()
    await expect(page).toHaveURL(/corso=new/)
    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(editor.getByText('Inserisci il nome del corso.')).toBeVisible()
    await expect(editor.getByText('Seleziona un servizio.')).toBeVisible()
    await editor.getByLabel('Nome del corso').fill('Pilates del venerdì')
    await editor.getByRole('radio', { name: 'Venerdì' }).click()
    await editor.getByLabel('Ora di inizio').fill('07:00')
    await pickOption(editor.getByLabel('Servizio', { exact: true }), { label: 'Pilates' })
    await editor.getByLabel('Luogo').fill('Sala piccola')
    await shot(page, testInfo, 'course-editor')
    await expectNoA11yViolations(page)
    await editor.getByRole('button', { name: 'Salva' }).click()
    await expect(editor).toBeHidden()
    await expect(page).toHaveURL(/\/corsi\/[0-9a-f-]{36}$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Pilates del venerdì' })).toBeVisible()
    await expect(page.getByText('Venerdì · 07:00 · 60 min').first()).toBeVisible()

    // Enrollment: only clients with a Pilates package valid today, Giulia's TIME preselected.
    await page.getByRole('button', { name: 'Iscrivi cliente' }).click()
    const enroll = sheet(page, 'Iscrivi cliente')
    await expect(enroll).toBeVisible()
    if (isMobile(testInfo)) {
      // Touch phones: full-screen client list instead of the dropdown.
      await enroll.getByRole('button', { name: 'Cliente', exact: true }).click()
      const picker = page.getByRole('dialog', { name: 'Cliente' })
      const choices = picker.getByRole('list').getByRole('button')
      await expect(choices).toHaveCount(3)
      await expect(choices.filter({ hasText: 'Giulia Esposito' })).toHaveCount(1)
      await expect(choices.filter({ hasText: 'Sofia Gallo' })).toHaveCount(1)
      await picker.getByRole('searchbox').fill('martina')
      await expect(choices).toHaveCount(0)
      await picker.getByRole('searchbox').fill('giulia')
      await picker.getByRole('button', { name: /Giulia Esposito/ }).click()
    } else {
      const combobox = enroll.getByRole('combobox', { name: 'Cliente' })
      await combobox.click()
      const options = page.getByRole('listbox', { name: 'Cliente' }).getByRole('option')
      await expect(options).toHaveCount(3)
      await expect(options.filter({ hasText: 'Giulia Esposito' })).toHaveCount(1)
      await expect(options.filter({ hasText: 'Sofia Gallo' })).toHaveCount(1)
      await combobox.fill('martina')
      await expect(options).toHaveCount(0)
      await combobox.fill('giulia')
      await page.getByRole('option', { name: /Giulia Esposito/ }).click()
    }
    await expect(enroll.getByTestId('client-combobox-selected')).toContainText('Giulia Esposito')
    const pkg = enroll.getByLabel('Pacchetto')
    await expectSelectValue(pkg, ids.giuliaPackage)
    await expect(pkg).toHaveText(/^A tempo · fino al /)
    await shot(page, testInfo, 'course-enroll')
    await expectNoA11yViolations(page)
    await enroll.getByRole('button', { name: 'Iscrivi' }).click()
    await expect(enroll).toBeHidden()
    const participants = page.getByTestId('course-participants')
    await expect(participants.getByRole('link', { name: 'Giulia Esposito' })).toBeVisible()
    await expect(participants).toContainText('1/10 iscritti')

    // Generation: today → 4 weeks; next week's Friday is "Ferie" (all day).
    await page.getByRole('button', { name: 'Genera lezioni' }).click()
    const generate = sheet(page, 'Genera lezioni')
    await expect(generate).toBeVisible()
    await generate.getByRole('button', { name: 'Genera' }).click()
    const result = generate.getByTestId('generation-result')
    await expect(result).toBeVisible()
    await expect(result).toContainText(/\d+ lezion[ei] creat[ae]/)
    await expect(
      result.getByTestId('skipped-occurrence').filter({ hasText: 'Non disponibile' }),
    ).toHaveCount(1)
    await shot(page, testInfo, 'course-generate')
    await expectNoA11yViolations(page)
    await generate.getByRole('button', { name: 'Fatto' }).click()
    await expect(generate).toBeHidden()

    // Generating again skips every date: "Già presente".
    await page.getByRole('button', { name: 'Genera lezioni' }).click()
    await expect(generate).toBeVisible()
    await generate.getByRole('button', { name: 'Genera' }).click()
    await expect(result).toContainText('Nessuna lezione creata')
    await expect(
      result.getByTestId('skipped-occurrence').filter({ hasText: 'Già presente' }).first(),
    ).toBeVisible()
    await generate.getByRole('button', { name: 'Fatto' }).click()
    await expect(generate).toBeHidden()

    // The first next lesson opens in the Agenda (day view + session sheet) with Giulia.
    const lesson = page.getByTestId('course-lesson').first()
    await expect(lesson).toBeVisible()
    await lesson.click()
    await expect(page).toHaveURL(/\/agenda\?vista=giorno&data=\d{4}-\d{2}-\d{2}&sessione=/)
    const detail = sheet(page, 'Pilates del venerdì')
    await expect(detail).toBeVisible()
    await expect(detail).toContainText('Giulia Esposito')
    await page.goBack()
    await expect(page.getByRole('heading', { level: 1, name: 'Pilates del venerdì' })).toBeVisible()

    // Unenroll with the confirmation.
    await participants.getByRole('button', { name: 'Rimuovi Giulia Esposito' }).click()
    const remove = page.getByRole('alertdialog', { name: 'Rimuovere Giulia Esposito dal corso?' })
    await remove.getByRole('button', { name: 'Rimuovi' }).click()
    await expect(participants.getByText('Nessun partecipante.')).toBeVisible()

    // Deactivate: hidden from the list until "Mostra disattivati".
    await page.getByRole('button', { name: 'Disattiva corso' }).click()
    const confirm = page.getByRole('alertdialog', { name: 'Disattivare il corso?' })
    await expect(confirm).toContainText('Le lezioni programmate future verranno annullate.')
    await confirm.getByRole('button', { name: 'Disattiva' }).click()
    await expect(page.getByRole('button', { name: 'Riattiva corso' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Iscrivi cliente' })).toBeDisabled()

    await openCourses(page, mobile)
    await expect(page).toHaveURL(/\/corsi$/)
    await expect(rows(page)).toHaveCount(1)
    await expect(rows(page).filter({ hasText: 'Pilates del venerdì' })).toHaveCount(0)
    await page.getByRole('switch', { name: 'Mostra disattivati' }).click()
    await expect(page).toHaveURL(/inattivi=1/)
    const created = rows(page).filter({ hasText: 'Pilates del venerdì' })
    await expect(created).toContainText('Disattivato')
    await expect(rows(page)).toHaveCount(3)
  })
})
