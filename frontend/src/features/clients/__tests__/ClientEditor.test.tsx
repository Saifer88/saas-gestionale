import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http } from 'msw'
import { getDb } from '@/mocks/db'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { mockClient, renderClients } from './helpers'
import { optionLabels, pickOption, selectValue } from '@/test/select'

async function openNew() {
  const view = renderClients('/clienti?editor=new', { desktop: true })
  const dialog = await screen.findByRole('dialog', { name: 'Nuovo cliente' })
  return { ...view, dialog }
}

describe('ClientEditor', () => {
  it('requires first and last name (Swift message)', async () => {
    const user = userEvent.setup()
    const { dialog } = await openNew()
    expect(within(dialog).getByText('Nome e cognome sono obbligatori.')).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('Nome'), 'Anna')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Inserisci sia il nome sia il cognome.',
    )
    expect(within(dialog).getByLabelText('Cognome')).toHaveAttribute('aria-invalid', 'true')
    expect(getDb().clients).toHaveLength(14)
  })

  it('rejects an invalid email', async () => {
    const user = userEvent.setup()
    const { dialog } = await openNew()
    await user.type(within(dialog).getByLabelText('Nome'), 'Anna')
    await user.type(within(dialog).getByLabelText('Cognome'), 'Verdi')
    await user.type(within(dialog).getByLabelText('Email'), 'anna@')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    expect(
      await within(dialog).findByText(
        'Inserisci un indirizzo email valido oppure lascia il campo vuoto.',
      ),
    ).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  })

  it('resets the rate when the service changes and lists only choosable options', async () => {
    const user = userEvent.setup()
    const { dialog } = await openNew()
    const service = within(dialog).getByLabelText('Servizio preferito')
    await waitFor(() => {
      expect(service).toBeEnabled()
    })
    const serviceOptions = await optionLabels(user, service)
    // The archived "Posturale" is not offered to a new client.
    expect(serviceOptions).toEqual([
      'Nessuno · usa le ultime scelte',
      'Personal training',
      'Pilates',
    ])
    expect(within(dialog).queryByLabelText('Tariffa preferita')).not.toBeInTheDocument()

    await pickOption(user, service, 'Personal training')
    const rate = within(dialog).getByLabelText('Tariffa preferita')
    expect(await optionLabels(user, rate)).toEqual([
      'Predefinita del servizio',
      'Singola 60 minuti · 50,00\u00a0€',
      'Singola 45 minuti · 40,00\u00a0€',
    ])
    await pickOption(user, rate, seedIds.rates.personal45)
    expect(selectValue(rate)).toBe(seedIds.rates.personal45)

    await pickOption(user, service, 'Pilates')
    const pilatesRate = within(dialog).getByLabelText('Tariffa preferita')
    expect(selectValue(pilatesRate)).toBe('')
    // Archived Pilates rate ("Promo lancio") is not offered.
    expect((await optionLabels(user, pilatesRate)).some((label) => label.includes('Promo lancio'))).toBe(
      false,
    )
  })

  it('warns about a possible duplicate and saves only after "Salva comunque"', async () => {
    const user = userEvent.setup()
    const { dialog, router } = await openNew()
    await user.type(within(dialog).getByLabelText('Nome'), '  martina ')
    await user.type(within(dialog).getByLabelText('Cognome'), 'ROSSI')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))

    const warning = await screen.findByRole('alertdialog', { name: 'Possibile cliente duplicato' })
    expect(warning).toHaveTextContent('Corrispondenze: Martina Rossi')
    await user.click(within(warning).getByRole('button', { name: 'Torna alla scheda' }))
    expect(getDb().clients).toHaveLength(14)
    expect(screen.getByRole('dialog', { name: 'Nuovo cliente' })).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    const again = await screen.findByRole('alertdialog', { name: 'Possibile cliente duplicato' })
    await user.click(within(again).getByRole('button', { name: 'Salva comunque' }))

    await waitFor(() => {
      expect(getDb().clients).toHaveLength(15)
    })
    const created = getDb().clients.at(-1)!
    expect(created).toMatchObject({ firstName: 'martina', lastName: 'ROSSI', phone: '' })
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/clienti/${created.id}`)
    })
    expect(router.state.location.search).toBe('')
    expect(await screen.findByText('Cliente creato')).toBeInTheDocument()
  })

  it('normalises and creates a client with every section', async () => {
    const user = userEvent.setup()
    const { dialog } = await openNew()
    await user.type(within(dialog).getByLabelText('Nome'), '  Anna   Maria ')
    await user.type(within(dialog).getByLabelText('Cognome'), 'Verdi')
    await user.click(within(dialog).getByRole('switch', { name: 'Data di nascita' }))
    const birth = within(dialog).getByLabelText('Nato il')
    await user.clear(birth)
    await user.type(birth, '1992-04-03')
    await user.type(within(dialog).getByLabelText('Email'), ' Anna.Verdi@Example.IT ')
    await user.type(within(dialog).getByLabelText('Codice fiscale'), 'vrdnnm92d43a662x')
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Note organizzative' }),
      'Solo mattina',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitFor(() => {
      expect(getDb().clients).toHaveLength(15)
    })
    expect(getDb().clients.at(-1)).toMatchObject({
      firstName: 'Anna Maria',
      lastName: 'Verdi',
      email: 'anna.verdi@example.it',
      taxCode: 'VRDNNM92D43A662X',
      birthDate: '1992-04-03',
      notes: 'Solo mattina',
    })
  })

  it('edits a client and PUTs "" for a cleared phone', async () => {
    const user = userEvent.setup()
    let body: Record<string, unknown> | null = null
    server.use(
      http.put('*/api/clients/:id', async ({ request }) => {
        body = (await request.clone().json()) as Record<string, unknown>
        // fall through to the mock handler
      }),
    )
    const { router } = renderClients(`/clienti/${seedIds.clients.martina}?editor=edit`, {
      desktop: true,
    })
    const dialog = await screen.findByRole('dialog', { name: 'Modifica cliente' })
    const phone = await within(dialog).findByLabelText('Telefono')
    expect(phone).toHaveValue('+39 333 123 4567')
    await user.clear(phone)
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))

    await waitFor(() => {
      expect(body).not.toBeNull()
    })
    expect(body).toMatchObject({
      firstName: 'Martina',
      phone: '',
      email: 'martina.rossi@example.it',
      preferredServiceId: seedIds.services.personal,
      preferredRateId: seedIds.rates.personal60,
      birthDate: '1990-01-01',
    })
    expect(mockClient(seedIds.clients.martina).phone).toBe('')
    expect(await screen.findByText('Modifiche salvate')).toBeInTheDocument()
    await waitFor(() => {
      expect(router.state.location.search).toBe('')
    })
    // Saving yourself is not a duplicate.
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('keeps an archived preferred service, marked as disattivato', async () => {
    const user = userEvent.setup()
    renderClients(`/clienti/${seedIds.clients.niccolo}?editor=edit`, { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Modifica cliente' })
    const service = await within(dialog).findByLabelText('Servizio preferito')
    await waitFor(() => {
      expect(selectValue(service)).toBe(seedIds.services.postural)
    })
    expect(await optionLabels(user, service)).toContain('Posturale · disattivato')
  })

  it('asks before discarding changes', async () => {
    const user = userEvent.setup()
    const { dialog, router } = await openNew()
    await user.type(within(dialog).getByLabelText('Nome'), 'Anna')
    await user.click(within(dialog).getByRole('button', { name: 'Annulla' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Annullare le modifiche?' })
    await user.click(within(confirm).getByRole('button', { name: 'Annulla modifiche' }))
    await waitFor(() => {
      expect(router.state.location.search).toBe('')
    })
  })
})
