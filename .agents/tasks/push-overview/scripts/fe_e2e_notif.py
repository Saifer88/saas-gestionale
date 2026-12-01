p = 'e2e/notifications.spec.ts'
s = open(p).read()
a = "    await expect(page.getByRole('button', { name: 'Invia notifica di prova' })).toBeVisible()"
assert a in s
s = s.replace(a, """    // The mock answers `testEnabled: true`: one test button per notification type.
    const tests = page.getByRole('group', { name: 'Invia notifica di prova' })
    await expect(tests.getByRole('button')).toHaveText(['Prova: inizio lezione', 'Prova: riepilogo'])""", 1)
a = "    await page.getByRole('button', { name: 'Invia notifica di prova' }).click()"
assert a in s
s = s.replace(a, "    await page.getByRole('button', { name: 'Prova: inizio lezione' }).click()", 1)

a = "  test('dailySummary off persists across a reload, lessonStart untouched'"
assert a in s
i = s.index(a)
s = s[:i] + """  test('includeAmount toggle under the daily summary saves and survives a reload', async ({
    page,
  }, testInfo) => {
    await login(page, '/impostazioni')
    const amount = page.getByRole('switch', { name: 'Incasso previsto nel testo' })
    await expect(amount).toBeChecked()
    await expect(page.getByText(/La modalità privacy dell'app non può nasconderlo/)).toBeVisible()
    await amount.click()
    await expect(amount).not.toBeChecked()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const raw = sessionStorage.getItem('gestionale.mockdb.v2')
          return raw
            ? (JSON.parse(raw) as { notificationPreferences: unknown }).notificationPreferences
            : null
        }),
      )
      .toEqual({
        lessonStart: { enabled: true, minutesBefore: 15 },
        dailySummary: { enabled: true, time: '07:30', includeAmount: false },
      })
    await page.reload()
    await expect(page.getByRole('switch', { name: 'Incasso previsto nel testo' })).not.toBeChecked()
    // Turning the summary off hides (inerts) its options.
    await page.getByRole('switch', { name: 'Riepilogo della giornata' }).click()
    await expect(page.getByRole('switch', { name: 'Incasso previsto nel testo' })).toBeHidden()
    await shot(page, testInfo, 'settings-notifications-amount')
    await expectNoA11yViolations(page)
  })

""" + s[i:]
open(p, 'w').write(s)
print('ok')
