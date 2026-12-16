import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getDb, mutateDb } from '@/mocks/db'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { addMonthsLocal, formatDay, toLocalDate, todayLocalDate } from '@/lib/dates'
import { capturePurchases, renderPackages } from './helpers'
import { optionLabels, pickOption } from '@/test/select'

const MONEY_ERROR =
  'Importo non valido: usare al massimo due decimali, senza separatori delle migliaia.'

async function openEditor(path: string, title: string) {
  renderPackages(path)
  const dialog = await screen.findByRole('dialog', { name: title })
  await within(dialog).findByLabelText('Prezzo totale del pacchetto (€)')
  return dialog
}

async function waitForClosed() {
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
}

/** A fresh LESSONS package for Lorenzo (no uses, nothing references it). */
function addFreshPackage(): string {
  const id = '9ac00000-0000-4000-8000-0000000000ff'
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
      notes: '',
      paymentMethod: 'CARD',
      invoiceDate: null,
      black: false,
      kind: 'LESSONS',
    })
  })
  return id
}

describe('PackageEditor', () => {
  afterEach(() => {
    server.events.removeAllListeners()
  })

  it('validates with the Swift messages before asking for the confirmation', async () => {
    const user = userEvent.setup()
    const dialog = await openEditor('/pacchetti?pacchetto=new&tipo=lezioni', 'Assegna pacchetto')
    await user.click(within(dialog).getByRole('button', { name: 'Registra' }))
    expect(await within(dialog).findByText('Seleziona un cliente attivo.')).toBeInTheDocument()
    expect(within(dialog).getByText('Seleziona un servizio.')).toBeInTheDocument()
    expect(within(dialog).getByText(MONEY_ERROR)).toBeInTheDocument()
    expect(within(dialog).getByRole('combobox', { name: 'Cliente attivo' })).toHaveFocus()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('offers active services only and registers a LESSONS package after the confirmation', async () => {
    const user = userEvent.setup()
    const bodies = capturePurchases()
    const before = getDb().packages.length
    const dialog = await openEditor('/pacchetti?pacchetto=new&tipo=lezioni', 'Assegna pacchetto')

    await user.type(within(dialog).getByRole('combobox', { name: 'Cliente attivo' }), 'martina')
    await user.click(await screen.findByRole('option', { name: /Martina Rossi/ }))
    expect(within(dialog).getByTestId('client-combobox-selected')).toHaveTextContent(
      'Martina Rossi',
    )

    const service = within(dialog).getByLabelText('Servizio')
    const options = await optionLabels(user, service)
    expect(options).toEqual(['Personal training', 'Pilates'])
    await pickOption(user, service, 'Personal training')

    expect(within(dialog).getByLabelText('Lezioni incluse')).toHaveValue('10')
    await user.click(within(dialog).getByRole('button', { name: '5 lezioni' }))
    expect(within(dialog).getByLabelText('Lezioni incluse')).toHaveValue('5')
    await user.click(within(dialog).getByRole('button', { name: '20 lezioni' }))
    expect(within(dialog).getByLabelText('Lezioni incluse')).toHaveValue('20')
    await user.click(within(dialog).getByRole('button', { name: '10 lezioni' }))
    await user.click(within(dialog).getByRole('switch', { name: 'Prevede una scadenza' }))
    expect(within(dialog).getByLabelText('Ultimo giorno utilizzabile')).toHaveValue(
      todayLocalDate(),
    )
    // Stripe → "Bianco" (the method drives the accounting until touched).
    await pickOption(user, within(dialog).getByLabelText('Modalità di pagamento'), 'STRIPE')
    expect(within(dialog).getByRole('radio', { name: 'Bianco' })).toBeChecked()
    await user.type(within(dialog).getByLabelText('Prezzo totale del pacchetto (€)'), '400')
    expect(within(dialog).getByRole('switch', { name: 'Pagato' })).not.toBeChecked()
    await user.click(within(dialog).getByRole('switch', { name: 'Pagato' }))
    await user.click(within(dialog).getByRole('button', { name: 'Registra' }))

    const confirm = await screen.findByRole('alertdialog', {
      name: 'Registrare pacchetto e incasso?',
    })
    expect(confirm).toHaveTextContent(
      /Verrà registrato un incasso di 400,00\s€ alla data di acquisto/,
    )
    expect(getDb().packages).toHaveLength(before)
    await user.click(within(confirm).getByRole('button', { name: 'Conferma pacchetto e incasso' }))
    await waitForClosed()

    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toEqual({
      clientId: seedIds.clients.martina,
      serviceId: seedIds.services.personal,
      kind: 'LESSONS',
      purchasedOn: `${todayLocalDate()}T00:00:00`,
      priceCents: 40000,
      paid: true,
      capacity: 10,
      expiresOn: `${todayLocalDate()}T23:59:59`,
      notes: '',
      paymentMethod: 'STRIPE',
      invoiceDate: null,
      black: false,
    })
    expect(getDb().packages).toHaveLength(before + 1)
    await waitFor(() => {
      expect(
        screen.getAllByTestId('package-row').some((row) =>
          row.textContent.includes('10 lezioni rimaste su 10'),
        ),
      ).toBe(true)
    })
  })

  it('TIME purchase: client prefilled from ?cliente=, computed expiry, no capacity', async () => {
    mutateDb((db) => {
      db.clients.find((c) => c.id === seedIds.clients.giulia)!.preferredPaymentMethod = 'STRIPE'
    })
    const user = userEvent.setup()
    const bodies = capturePurchases()
    const dialog = await openEditor(
      `/pacchetti?cliente=${seedIds.clients.giulia}&pacchetto=new&tipo=tempo`,
      'Assegna pacchetto',
    )
    expect(within(dialog).getByTestId('client-combobox-selected')).toHaveTextContent(
      'Giulia Esposito',
    )
    expect(within(dialog).getByRole('radio', { name: 'A tempo' })).toBeChecked()
    expect(within(dialog).queryByLabelText('Lezioni incluse')).not.toBeInTheDocument()
    expect(within(dialog).getByLabelText('Data di avvio')).toBeInTheDocument()
    await pickOption(user, within(dialog).getByLabelText('Servizio'), 'Pilates')
    await user.click(within(dialog).getByRole('radio', { name: '3 mesi' }))
    const lastDay = toLocalDate(addMonthsLocal(new Date(), 3))
    expect(within(dialog).getByTestId('time-expiry')).toHaveTextContent(formatDay(lastDay))
    await user.type(within(dialog).getByLabelText('Prezzo totale del pacchetto (€)'), '300')
    await user.click(within(dialog).getByRole('button', { name: 'Registra' }))
    const confirm = await screen.findByRole('alertdialog')
    expect(confirm).toHaveTextContent('senza registrare un pagamento')
    await user.click(within(confirm).getByRole('button', { name: 'Conferma pacchetto da pagare' }))
    await waitForClosed()

    expect(bodies).toHaveLength(1)
    expect(bodies[0]).not.toHaveProperty('capacity')
    expect(bodies[0]).toMatchObject({
      clientId: seedIds.clients.giulia,
      serviceId: seedIds.services.pilates,
      kind: 'TIME',
      priceCents: 30000,
      expiresOn: `${lastDay}T23:59:59`,
      paymentMethod: 'STRIPE',
      black: false,
    })
  })

  it('edit: capacity cannot go under the used lessons, delete is disabled, save PUTs', async () => {
    const user = userEvent.setup()
    const id = seedIds.packages.martina
    const dialog = await openEditor(`/pacchetti/${id}?pacchetto=edit`, 'Modifica pacchetto')
    expect(within(dialog).getByText('Martina Rossi')).toBeInTheDocument()
    expect(within(dialog).queryByLabelText('Servizio')).not.toBeInTheDocument()
    expect(
      within(dialog).getByText(
        'Sono già state utilizzate 4 lezioni: il minimo non può scendere sotto questo valore.',
      ),
    ).toBeInTheDocument()
    const capacity = within(dialog).getByLabelText('Lezioni incluse')
    await user.clear(capacity)
    await user.type(capacity, '2{Enter}')
    expect(capacity).toHaveValue('4')
    expect(within(dialog).getByRole('button', { name: 'Una lezione in meno' })).toBeDisabled()

    const remove = within(dialog).getByRole('button', { name: 'Elimina pacchetto' })
    expect(remove).toBeDisabled()
    expect(
      within(dialog).getByText(/Non eliminabile: ha lezioni già utilizzate\./),
    ).toBeInTheDocument()

    const price = within(dialog).getByLabelText('Prezzo totale del pacchetto (€)')
    expect(price).toHaveValue('400,00')
    await user.clear(price)
    await user.type(price, '380')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitForClosed()
    const stored = getDb().packages.find((pkg) => pkg.id === id)
    expect(stored).toMatchObject({ priceCents: 38000, capacity: 4 })
    // No income confirmation on edit (Swift).
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('deletes an unused package after the confirmation and goes back to the list', async () => {
    const user = userEvent.setup()
    const id = addFreshPackage()
    const { router } = renderPackages(`/pacchetti/${id}?pacchetto=edit`)
    const dialog = await screen.findByRole('dialog', { name: 'Modifica pacchetto' })
    await user.click(await within(dialog).findByRole('button', { name: 'Elimina pacchetto' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Eliminare il pacchetto?' })
    await user.click(within(confirm).getByRole('button', { name: 'Elimina pacchetto' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/pacchetti')
    })
    expect(getDb().packages.some((pkg) => pkg.id === id)).toBe(false)
    expect(await screen.findByText('Pacchetto eliminato')).toBeInTheDocument()
  })

  it('shows the 409 message when the package is referenced by an appointment', async () => {
    const user = userEvent.setup()
    const id = addFreshPackage()
    mutateDb((db) => {
      db.participants.push({
        id: '9a710000-0000-4000-8000-0000000000ff',
        sessionId: seedIds.sessions.chiaraPlanned,
        clientId: seedIds.clients.lorenzo,
        priceCents: 0,
        packageId: id,
        paymentMethod: 'CASH',
        paid: false,
        black: false,
      })
    })
    renderPackages(`/pacchetti/${id}?pacchetto=edit`)
    const dialog = await screen.findByRole('dialog', { name: 'Modifica pacchetto' })
    await user.click(await within(dialog).findByRole('button', { name: 'Elimina pacchetto' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Eliminare il pacchetto?' })
    await user.click(within(confirm).getByRole('button', { name: 'Elimina pacchetto' }))
    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('Eliminazione non riuscita')
    expect(alert).toHaveTextContent('Il pacchetto è in uso in appuntamenti o corsi.')
    expect(getDb().packages.some((pkg) => pkg.id === id)).toBe(true)
  })
})
