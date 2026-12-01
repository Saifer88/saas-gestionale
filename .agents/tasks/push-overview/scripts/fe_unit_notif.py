p = 'src/features/notifications/__tests__/NotificationSettings.test.tsx'
s = open(p).read()
a = s.rindex('})')
s = s[:a].rstrip() + """

  it('saves includeAmount on its own and explains the privacy limit', async () => {
    const user = userEvent.setup()
    const puts = capturePuts()
    renderWithProviders(<NotificationSettings />)
    const amount = await screen.findByRole('switch', { name: 'Incasso previsto nel testo' })
    expect(amount).toBeChecked()
    expect(amount).toHaveAccessibleDescription(/La modalità privacy dell'app non può nasconderlo/)
    await user.click(amount)
    await waitFor(() => {
      expect(getDb().notificationPreferences.dailySummary.includeAmount).toBe(false)
    })
    expect(puts).toEqual([
      {
        ...defaultNotificationPreferences,
        dailySummary: { enabled: true, time: '07:30', includeAmount: false },
      },
    ])
  })

  it('shows one test button per type only when the server enables the test endpoint', async () => {
    const user = userEvent.setup()
    const { registration } = stubPush({ permission: 'granted', subscribed: true })
    const first = renderWithProviders(<NotificationSettings />)
    const group = await screen.findByRole('group', { name: 'Invia notifica di prova' })
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Prova: inizio lezione',
      'Prova: riepilogo',
    ])
    await user.click(within(group).getByRole('button', { name: 'Prova: riepilogo' }))
    expect(await screen.findByText('Notifica di prova inviata')).toBeVisible()
    // Vitest runs without VITE_API_MOCKS: the real backend delivers the push, nothing is shown locally.
    expect(registration.showNotification).not.toHaveBeenCalled()
    first.unmount()

    server.use(
      http.get('*/api/push/vapid-public-key', () =>
        HttpResponse.json({ publicKey: 'BAAA', testEnabled: false }),
      ),
    )
    renderWithProviders(<NotificationSettings />)
    await waitFor(() => {
      expect(screen.getByTestId('push-device')).toHaveAttribute('data-state', 'subscribed')
    })
    expect(screen.queryByTestId('push-test')).toBeNull()
  })
})
"""
s = s.replace("import { screen, waitFor } from '@testing-library/react'",
              "import { screen, waitFor, within } from '@testing-library/react'", 1)
open(p, 'w').write(s)
print('ok')
