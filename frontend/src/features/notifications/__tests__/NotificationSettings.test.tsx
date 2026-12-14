import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { NotificationPreferences } from '@/api/types'
import { getDb } from '@/mocks/db'
import { server } from '@/mocks/node'
import { pickOption } from '@/test/select'
import { renderWithProviders, signIn } from '@/test/utils'
import { NotificationSettings } from '../NotificationSettings'
import { defaultNotificationPreferences } from '../types'
import { stubPush, unstubPush } from './pushStubs'

function capturePuts() {
  const bodies: NotificationPreferences[] = []
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'PUT' && request.url.endsWith('/api/notifications/preferences')) {
      void request
        .clone()
        .json()
        .then((body: unknown) => {
          bodies.push(body as NotificationPreferences)
        })
    }
  })
  return bodies
}

describe('NotificationSettings', () => {
  beforeEach(() => {
    signIn()
  })
  afterEach(() => {
    server.events.removeAllListeners()
    unstubPush()
  })

  it('toggles one type with a PUT that changes only that type, and it survives a reload', async () => {
    const user = userEvent.setup()
    const puts = capturePuts()
    const first = renderWithProviders(<NotificationSettings />)

    const summary = await screen.findByRole('switch', { name: 'Riepilogo della giornata' })
    const lesson = screen.getByRole('switch', { name: 'Inizio lezione' })
    expect(summary).toBeChecked()
    expect(lesson).toBeChecked()

    await user.click(summary)
    expect(summary).not.toBeChecked()
    await waitFor(() => {
      expect(getDb().notificationPreferences.dailySummary.enabled).toBe(false)
    })
    expect(puts).toEqual([
      {
        ...defaultNotificationPreferences,
        dailySummary: { ...defaultNotificationPreferences.dailySummary, enabled: false },
      },
    ])
    expect(getDb().notificationPreferences.lessonStart).toEqual(
      defaultNotificationPreferences.lessonStart,
    )

    // "Reload": a fresh query client reads the preferences from the server again.
    first.unmount()
    renderWithProviders(<NotificationSettings />)
    expect(
      await screen.findByRole('switch', { name: 'Riepilogo della giornata' }),
    ).not.toBeChecked()
    expect(screen.getByRole('switch', { name: 'Inizio lezione' })).toBeChecked()
  })

  it('saves the summary lead independently of the lesson reminder', async () => {
    const user = userEvent.setup()
    // Simulate session storage written by the previous mock.
    Reflect.deleteProperty(getDb().notificationPreferences.dailySummary, 'minutesBefore')
    const first = renderWithProviders(<NotificationSettings />)
    const label = { name: 'Anticipo sulla prima lezione' }
    const select = await screen.findByRole('combobox', label)
    expect(select).toHaveTextContent('30 minuti prima')
    await pickOption(user, select, '1 ora prima')
    await waitFor(() => expect(getDb().notificationPreferences.dailySummary.minutesBefore).toBe(60))
    expect(getDb().notificationPreferences.lessonStart).toEqual(
      defaultNotificationPreferences.lessonStart,
    )
    first.unmount()
    renderWithProviders(<NotificationSettings />)
    expect(await screen.findByRole('combobox', label)).toHaveTextContent('1 ora prima')
  })

  it('rolls back and warns when saving fails', async () => {
    const user = userEvent.setup()
    server.use(
      http.put('*/api/notifications/preferences', () =>
        HttpResponse.json(
          { status: 500, error: 'Internal Server Error', message: 'boom', details: [] },
          { status: 500 },
        ),
      ),
    )
    renderWithProviders(<NotificationSettings />)
    const lesson = await screen.findByRole('switch', { name: 'Inizio lezione' })
    await user.click(lesson)
    expect(await screen.findByText('Impossibile salvare la preferenza. Riprova.')).toBeVisible()
    await waitFor(() => {
      expect(lesson).toBeChecked()
    })
    expect(getDb().notificationPreferences.lessonStart.enabled).toBe(true)
  })

  it('shows the add-to-home-screen guidance instead of a switch without the Push API', async () => {
    stubPush({ pushManager: false })
    renderWithProviders(<NotificationSettings />)
    expect(await screen.findByTestId('push-install-guidance')).toBeVisible()
    expect(screen.getByTestId('push-device')).toHaveAttribute('data-state', 'needs-install')
    expect(screen.queryByRole('switch', { name: 'Notifiche su questo dispositivo' })).toBeNull()
  })

  it('subscribes the device from the master switch', async () => {
    const user = userEvent.setup()
    stubPush()
    renderWithProviders(<NotificationSettings />)
    const device = await screen.findByRole('switch', { name: 'Notifiche su questo dispositivo' })
    await waitFor(() => {
      expect(device).toBeEnabled()
    })
    await user.click(device)
    await waitFor(() => {
      expect(device).toBeChecked()
    })
    expect(getDb().pushSubscriptions).toHaveLength(1)
  })

  it('explains how to re-enable blocked notifications', async () => {
    stubPush({ permission: 'denied' })
    renderWithProviders(<NotificationSettings />)
    expect(await screen.findByText('Hai bloccato le notifiche per questa app.')).toBeVisible()
    expect(screen.queryByRole('switch', { name: 'Notifiche su questo dispositivo' })).toBeNull()
  })

  it('explains that surnames and earnings remain visible in notifications', async () => {
    const user = userEvent.setup()
    renderWithProviders(<NotificationSettings />)
    await user.click(await screen.findByRole('button', { name: 'Informazioni: Cosa ricevere' }))
    expect(await screen.findByTestId('info-tip-content')).toHaveTextContent(
      /Le notifiche mostrano i cognomi dei clienti/,
    )
    expect(screen.queryByRole('switch', { name: 'Incasso previsto nel testo' })).toBeNull()
  })

  it('shows one test button per type only when the server enables the test endpoint', async () => {
    const user = userEvent.setup()
    const { registration } = stubPush({ permission: 'granted', subscribed: true })
    const showNotification = vi.spyOn(registration, 'showNotification')
    const first = renderWithProviders(<NotificationSettings />)
    const group = await screen.findByRole('group', { name: 'Invia notifica di prova' })
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Prova: inizio lezione', 'Prova: riepilogo'])
    await user.click(within(group).getByRole('button', { name: 'Prova: riepilogo' }))
    expect(await screen.findByText('Notifica accettata dal servizio push')).toBeVisible()
    // Vitest runs without VITE_API_MOCKS: the real backend delivers the push, nothing is shown locally.
    expect(showNotification).not.toHaveBeenCalled()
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
    expect(await screen.findByText("L'invio di prova non è abilitato sul server.")).toBeVisible()
  })
})
