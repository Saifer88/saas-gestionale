import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { routes } from '@/app/router'
import { sessionAccountId } from '@/auth/session'
import { toLocalDate } from '@/lib/dates'
import { getDb, mutateDb } from '@/mocks/db'
import { seedIds } from '@/mocks/seed'
import { renderRoutes, signIn } from '@/test/utils'

const { clients, sessions } = seedIds

/**
 * Martina Rossi also booked at 18:00 today (she already has 09:00). Today's course lessons are
 * dropped: on Tuesdays the seed puts Giulia and Matteo in Pilates at 19:00 too, a second
 * double booking that would make the scenario depend on the weekday.
 */
function bookMartinaTwice() {
  mutateDb((db) => {
    const today = toLocalDate(new Date())
    const courseToday = new Set(
      db.sessions
        .filter((session) => session.courseId && session.startDate.startsWith(today))
        .map((session) => session.id),
    )
    db.sessions = db.sessions.filter((session) => !courseToday.has(session.id))
    db.participants = db.participants.filter((p) => !courseToday.has(p.sessionId))
    db.sessions.push({
      id: 'martina-evening',
      startDate: `${today}T18:00:00`,
      durationMinutes: 60,
      serviceId: seedIds.services.personal,
      courseId: null,
      notes: '',
      status: 'PLANNED',
      invoiceDate: null,
    })
    db.participants.push({
      id: 'martina-evening-p',
      sessionId: 'martina-evening',
      clientId: clients.martina,
      priceCents: 5000,
      packageId: null,
      paymentMethod: 'CASH',
      paid: false,
      black: false,
    })
  })
}

function render(path: string, { packageAlert = true }: { packageAlert?: boolean } = {}) {
  globalThis.__mediaMatches = () => false
  window.scrollTo = () => undefined
  const accountId = sessionAccountId(signIn())
  mutateDb((db) => {
    for (const account of db.accounts) account.packageAlert = packageAlert
  })
  return { accountId, ...renderRoutes(routes, path) }
}

const card = (id: string) =>
  screen.getAllByTestId('session-card').find((element) => element.dataset.sessionId === id)

describe('double booking alert', () => {
  it('marks both cards, explains on tap and signals it on the header bell', { timeout: 15000 }, async () => {
    bookMartinaTwice()
    const user = userEvent.setup()
    render('/agenda', { packageAlert: false })
    await waitFor(() => {
      expect(card('martina-evening')).toBeDefined()
    })
    const morning = card(sessions.martinaToday)!
    const marker = await within(morning).findByRole('button', {
      name: 'Avviso: Prenotazione doppia nello stesso giorno',
    })
    expect(
      within(card('martina-evening')!).getByRole('button', { name: /^Avviso:/ }),
    ).toBeInTheDocument()
    // Only Martina is flagged.
    expect(within(card(sessions.groupToday)!).queryByTestId('alert-marker')).toBeNull()

    await user.click(marker)
    const details = await screen.findByTestId('alert-details')
    expect(details).toHaveTextContent(/Martina Rossi ha 2 appuntamenti/)
    expect(details).toHaveTextContent('09:00 · Personal training (questo)')
    expect(details).toHaveTextContent('18:00 · Personal training')

    const bell = screen.getByTestId('today-button')
    expect(within(bell).getByTestId('alert-signal')).toBeInTheDocument()
    expect(bell.getAttribute('aria-description')).toMatch(/1 avviso$/)

    await user.click(bell)
    const section = await screen.findByRole('region', { name: /Avvisi/ })
    expect(section).toHaveTextContent('Martina Rossi')
    expect(section).toHaveTextContent('2 appuntamenti')
  })

  it('shows nothing once turned off in Impostazioni › Notifiche', async () => {
    bookMartinaTwice()
    const user = userEvent.setup()
    const { accountId } = render('/impostazioni/notifiche', { packageAlert: false })
    const toggle = await screen.findByRole('switch', { name: 'Prenotazione doppia' })
    expect(toggle).toBeChecked()
    await user.click(toggle)
    await waitFor(() => {
      expect(getDb().accounts.find((a) => a.id === accountId)?.doubleBookingAlert).toBe(false)
    })
    expect(screen.queryByTestId('alert-signal')).toBeNull()
  })
})

describe('package alert', () => {
  it("flags Andrea's booking beyond his used-up package on the card and in Oggi", { timeout: 15000 }, async () => {
    const user = userEvent.setup()
    render('/agenda')
    await waitFor(() => {
      expect(card(sessions.andreaExhausted)).toBeDefined()
    })
    const andrea = card(sessions.andreaExhausted)!
    const marker = await within(andrea).findByRole('button', {
      name: 'Avviso: Pacchetto insufficiente',
    })
    expect(within(card(sessions.martinaToday)!).queryByTestId('alert-marker')).toBeNull()
    await user.click(marker)
    expect(await screen.findByTestId('alert-details')).toHaveTextContent(
      'Il pacchetto di Andrea Bruno non copre questa lezione: 5 lezioni svolte e 1 prenotate su 5.',
    )
    await user.keyboard('{Escape}')

    await user.click(screen.getByTestId('today-button'))
    const item = await within(await screen.findByRole('region', { name: /Avvisi/ })).findByTestId(
      'package-alert',
    )
    expect(item).toHaveTextContent('Andrea Bruno')
    expect(item).toHaveTextContent('1 prenotazione non coperta dal pacchetto')
  })

  it('can be turned off on its own', async () => {
    render('/impostazioni/notifiche', { packageAlert: false })
    expect(await screen.findByRole('switch', { name: 'Pacchetto insufficiente' })).not.toBeChecked()
    expect(screen.getByRole('switch', { name: 'Prenotazione doppia' })).toBeChecked()
  })
})

describe('Impostazioni menu (phones)', () => {
  it('lists the settings pages and opens each one as its own screen', async () => {
    const user = userEvent.setup()
    render('/impostazioni')
    const menu = await screen.findByTestId('settings-menu')
    expect(within(menu).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Notifiche',
      'Aspetto',
      'Privacy',
      'Agenda',
      'Lingua',
      'App',
      'Esporta dati',
      'Account',
      'Informazioni',
    ])
    expect(within(menu.parentElement!).getByRole('button', { name: 'Esci' })).toBeInTheDocument()
    await user.click(within(menu).getByRole('link', { name: 'Aspetto' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Aspetto' })).toBeInTheDocument()
    expect(screen.queryByTestId('settings-menu')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Impostazioni' }))
    expect(await screen.findByTestId('settings-menu')).toBeInTheDocument()
  })
})
