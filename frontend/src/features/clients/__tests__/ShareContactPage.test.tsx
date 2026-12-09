import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { seedIds } from '@/mocks/seed'
import { mockClient, renderClients } from './helpers'

const { clients } = seedIds

describe('ShareContactPage', () => {
  it('suggests the client with the same name and saves the shared number on it', async () => {
    const user = userEvent.setup()
    renderClients('/condividi?nome=Martina&cognome=Rossi&telefono=%2B39+347+000+1122')
    expect(await screen.findByRole('heading', { level: 1, name: 'Contatto condiviso' })).toBeVisible()
    const suggestions = await screen.findByRole('list', { name: 'Clienti con un nome simile' })
    await user.click(within(suggestions).getByRole('button', { name: /Martina Rossi/ }))
    expect(
      await screen.findByText('Il numero attuale +39 333 123 4567 verrà sostituito.'),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Salva il numero su Martina Rossi' }))
    expect(await screen.findByRole('link', { name: 'Apri WhatsApp' })).toHaveAttribute(
      'href',
      'https://wa.me/393470001122',
    )
    expect(mockClient(clients.martina).phone).toBe('+39 347 000 1122')
  })

  it('lets the user pick one of several numbers and says who already has it', async () => {
    const user = userEvent.setup()
    renderClients('/condividi?nome=Mario&telefono=0805+999999&telefono=%2B39+333+123+4567')
    const second = await screen.findByRole('button', { name: '+39 333 123 4567' })
    await user.click(second)
    expect(second).toHaveAttribute('aria-pressed', 'true')
    const owner = await screen.findByText('Questo numero è già salvato in:')
    expect(owner.closest('[role="status"]')).toHaveTextContent('Martina Rossi')
  })

  it('"Crea un nuovo cliente" opens the editor with name and number filled in', async () => {
    const user = userEvent.setup()
    const { router } = renderClients('/condividi?nome=Ada&cognome=Lovelace&telefono=347+000+1122')
    await user.click(await screen.findByRole('button', { name: 'Crea un nuovo cliente' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/clienti')
    })
    const dialog = await screen.findByRole('dialog', { name: 'Nuovo cliente' })
    expect(within(dialog).getByLabelText('Nome')).toHaveValue('Ada')
    expect(within(dialog).getByLabelText('Cognome')).toHaveValue('Lovelace')
    expect(within(dialog).getByLabelText('Telefono')).toHaveValue('347 000 1122')
  })

  it('explains how to share again when no number arrived', async () => {
    renderClients('/condividi?errore=1')
    expect(await screen.findByText('Condivisione non riuscita')).toBeVisible()
    expect(screen.getByText(/Visualizza in rubrica/)).toBeVisible()
  })
})
