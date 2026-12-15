import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { getClient } from '@/api/clients'
import { getPackage } from '@/api/packages'
import { mutateDb } from '@/mocks/db'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { todayLocalDate } from '@/lib/dates'
import { renderPackages } from './helpers'

describe('PackageDetailPage', () => {
  it('toggles payment without changing credits and refreshes the client debt', async () => {
    const user = userEvent.setup()
    const { router } = renderPackages(`/pacchetti/${seedIds.packages.giulia}`)
    await screen.findByRole('heading', { level: 1, name: 'Pacchetto a tempo' })
    const before = await getClient(seedIds.clients.giulia)
    const pkg = await getPackage(seedIds.packages.giulia)
    const toggle = screen.getByRole('button', { name: 'Pagato: Giulia Esposito' })
    expect(toggle).toHaveAttribute('aria-pressed', 'true')

    await user.click(toggle)
    await waitFor(() => expect(toggle).toHaveAttribute('aria-pressed', 'false'))
    expect((await getClient(pkg.clientId)).balanceCents).toBe(before.balanceCents + pkg.priceCents)
    expect(await getPackage(pkg.id)).toMatchObject({
      paid: false,
      usedCredits: pkg.usedCredits,
      remainingCredits: pkg.remainingCredits,
      expiresOn: pkg.expiresOn,
    })
    expect(router.state.location.pathname).toBe(`/pacchetti/${pkg.id}`)
    await user.click(toggle)
    await waitFor(() => expect(toggle).toHaveAttribute('aria-pressed', 'true'))
    expect(await screen.findByText('Pagamento registrato')).toBeVisible()
    expect((await getClient(pkg.clientId)).balanceCents).toBe(before.balanceCents)
  })

  it('keeps the original status and notifies when changing payment fails', async () => {
    const user = userEvent.setup()
    server.use(
      http.put('/api/packages/:id', () =>
        HttpResponse.json(
          { status: 400, error: 'Bad Request', message: 'Pagamento non aggiornato' },
          { status: 400 },
        ),
      ),
    )
    renderPackages(`/pacchetti/${seedIds.packages.martina}`)
    const toggle = await screen.findByRole('button', { name: 'Pagato: Martina Rossi' })
    await user.click(toggle)
    expect(await screen.findByText('Pagamento non aggiornato')).toBeInTheDocument()
    expect(screen.queryByText('Pagamento annullato')).not.toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect((await getPackage(seedIds.packages.martina)).paid).toBe(true)
  })

  it('shows counters, uses (completed) apart from bookings, and links', async () => {
    const id = seedIds.packages.martina
    renderPackages(`/pacchetti/${id}`)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Pacchetto da 10 lezioni' }),
    ).toBeInTheDocument()
    const summary = screen.getByTestId('package-summary')
    expect(summary).toHaveTextContent('6 lezioni rimaste su 10')
    expect(summary).toHaveTextContent('4 completate')
    expect(
      within(summary).getByTestId('package-usage').querySelectorAll('[data-slot="done"]'),
    ).toHaveLength(4)
    expect(summary).toHaveTextContent(/Prezzo\s*400,00\s€/)
    expect(summary).toHaveTextContent('Carta')
    expect(summary).toHaveTextContent('Bianco')

    const uses = await screen.findByTestId('package-uses-list')
    expect(within(uses).getAllByTestId('package-session')).toHaveLength(4)
    expect(uses).toHaveTextContent('Completata')
    const bookings = screen.getByTestId('package-bookings-list')
    const booked = within(bookings).getAllByTestId('package-session')
    expect(booked).toHaveLength(2)
    expect(booked[0]).toHaveAttribute(
      'href',
      `/agenda?data=${todayLocalDate()}&sessione=${seedIds.sessions.martinaToday}`,
    )
    expect(screen.getByTestId('package-bookings')).toHaveTextContent(
      'Le prenotazioni non riducono le lezioni residue.',
    )

    const article = screen.getByRole('article')
    expect(within(article).getByRole('link', { name: 'Martina Rossi' })).toHaveAttribute(
      'href',
      `/clienti/${seedIds.clients.martina}`,
    )
    expect(
      within(article).getByRole('link', { name: 'Movimenti e saldo cliente' }),
    ).toHaveAttribute('href', `/clienti/${seedIds.clients.martina}`)
  })

  it('opens the editor with delete disabled when lessons were used', async () => {
    const user = userEvent.setup()
    const { router } = renderPackages(`/pacchetti/${seedIds.packages.martina}`)
    await screen.findByRole('heading', { level: 1, name: 'Pacchetto da 10 lezioni' })
    await user.click(screen.getByRole('button', { name: 'Modifica' }))
    expect(router.state.location.search).toBe('?pacchetto=edit')
    const dialog = await screen.findByRole('dialog', { name: 'Modifica pacchetto' })
    expect(await within(dialog).findByRole('button', { name: 'Elimina pacchetto' })).toBeDisabled()
  })

  it('shows the Swift empty texts for a package never used nor booked', async () => {
    const user = userEvent.setup()
    const id = '9ac00000-0000-4000-8000-0000000000fe'
    mutateDb((db) => {
      db.packages.push({
        id,
        clientId: seedIds.clients.lorenzo,
        serviceId: seedIds.services.personal,
        purchasedOn: `${todayLocalDate()}T00:00:00`,
        priceCents: 20000,
        paid: true,
        capacity: 5,
        expiresOn: null,
        notes: 'Regalo di compleanno',
        paymentMethod: 'CASH',
        invoiceDate: null,
        black: true,
        kind: 'LESSONS',
      })
    })
    renderPackages(`/pacchetti/${id}`)
    await screen.findByRole('heading', { level: 1, name: 'Pacchetto da 5 lezioni' })
    expect(
      await screen.findByText(
        'Nessuna lezione utilizzata. Le prenotazioni non riducono le lezioni residue.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Nessuna prenotazione futura con questo pacchetto.'),
    ).toBeInTheDocument()
    const summary = screen.getByTestId('package-summary')
    expect(summary).toHaveTextContent('5 lezioni rimaste su 5')
    expect(summary).toHaveTextContent('Nessuna scadenza')
    expect(summary).toHaveTextContent('Nero')
    expect(summary).toHaveTextContent('Regalo di compleanno')
    await user.click(screen.getByRole('button', { name: 'Modifica' }))
    const dialog = await screen.findByRole('dialog', { name: 'Modifica pacchetto' })
    expect(await within(dialog).findByRole('button', { name: 'Elimina pacchetto' })).toBeEnabled()
  })

  it('TIME package: unlimited sessions, no progress bar', async () => {
    renderPackages(`/pacchetti/${seedIds.packages.giulia}`)
    await screen.findByRole('heading', { level: 1, name: 'Pacchetto a tempo' })
    const summary = screen.getByTestId('package-summary')
    expect(summary).toHaveTextContent('A tempo')
    expect(summary).toHaveTextContent('Sedute illimitate fino alla scadenza')
    expect(within(summary).queryByTestId('package-usage')).not.toBeInTheDocument()
    expect(summary).toHaveTextContent('Data di avvio')
  })

  it('shows "Elemento non disponibile" for an unknown package', async () => {
    renderPackages('/pacchetti/00000000-0000-4000-8000-000000000000')
    expect(await screen.findByText('Elemento non disponibile')).toBeInTheDocument()
  })
})
