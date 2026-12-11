import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mutateDb } from '@/mocks/db'
import { seedIds } from '@/mocks/seed'
import { renderClients } from './helpers'

function rows() {
  return screen.getAllByTestId('client-row')
}

function rowOf(name: string) {
  const row = rows().find((item) => item.textContent.includes(name))
  if (!row) throw new Error(`row ${name} not found`)
  return row
}

describe('ClientsListPane', () => {
  it('lists active clients by surname with the footer count', async () => {
    renderClients('/clienti')
    expect(await screen.findByText('Martina Rossi')).toBeInTheDocument()
    expect(rows()).toHaveLength(12)
    expect(rows()[0]).toHaveTextContent('Andrea Bruno')
    expect(screen.getByText('Clienti visualizzati: 12')).toBeInTheDocument()
    expect(screen.queryByText('Davide Costa')).not.toBeInTheDocument()
  })

  it('searches without accents, across tokens and phone digits', async () => {
    const user = userEvent.setup()
    renderClients('/clienti')
    const search = await screen.findByRole('searchbox', { name: 'Cerca clienti' })
    await user.type(search, 'niccolo')
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toHaveTextContent('Niccolò Zanardelli')
    expect(screen.getByText('Clienti visualizzati: 1')).toBeInTheDocument()

    await user.clear(search)
    await user.type(search, '347765')
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toHaveTextContent('Zanardelli')

    await user.click(screen.getByRole('button', { name: 'Cancella ricerca' }))
    expect(search).toHaveValue('')
    expect(rows()).toHaveLength(12)
  })

  it('switches Attivi / Archiviati / Tutti and keeps the filter in the URL', async () => {
    const user = userEvent.setup()
    const { router } = renderClients('/clienti')
    await screen.findByText('Martina Rossi')

    await user.click(screen.getByRole('radio', { name: 'Archiviati' }))
    expect(rows()).toHaveLength(2)
    expect(rows()[0]).toHaveTextContent('Davide Costa')
    expect(within(rows()[0]!).getByText('Archiviato')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?filtro=archiviati')
    // Detail links keep the filter.
    expect(rows()[0]).toHaveAttribute(
      'href',
      `/clienti/${seedIds.clients.davide}?filtro=archiviati`,
    )

    await user.click(screen.getByRole('radio', { name: 'Tutti' }))
    expect(rows()).toHaveLength(14)
    expect(router.state.location.search).toBe('?filtro=tutti')

    await user.click(screen.getByRole('radio', { name: 'Attivi' }))
    expect(rows()).toHaveLength(12)
    expect(router.state.location.search).toBe('')
  })

  it('reads the filter from the URL', async () => {
    renderClients('/clienti?filtro=archiviati')
    expect(await screen.findByText('Ilaria Giordano')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Archiviati' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
  })

  it('shows "Da saldare" with the amount only when the balance is positive', async () => {
    renderClients('/clienti')
    await screen.findByText('Martina Rossi')
    const martina = rowOf('Martina Rossi')
    expect(within(martina).getByText('Da saldare')).toBeInTheDocument()
    expect(martina).toHaveTextContent(/100,00\s€/)
    // Giulia is even, Lorenzo is in credit: no badge.
    expect(within(rowOf('Giulia Esposito')).queryByText('Da saldare')).not.toBeInTheDocument()
    expect(within(rowOf('Lorenzo Ricci')).queryByText('Da saldare')).not.toBeInTheDocument()
    // Phone first, email when there is no phone.
    expect(martina).toHaveTextContent('+39 333 123 4567')
    expect(rowOf('Chiara Marino')).toHaveTextContent('chiara.marino@example.it')
  })

  it('has the Swift empty state for a search with no results', async () => {
    const user = userEvent.setup()
    renderClients('/clienti')
    await user.type(await screen.findByRole('searchbox'), 'zzzz')
    expect(screen.getByText('Nessun cliente trovato')).toBeInTheDocument()
    expect(screen.getByText('Prova a cambiare la ricerca o il filtro.')).toBeInTheDocument()
    expect(screen.getByText('Clienti visualizzati: 0')).toBeInTheDocument()
  })

  it('invites to create the first client when the anagrafica is empty', async () => {
    const user = userEvent.setup()
    mutateDb((db) => {
      db.clients = []
    })
    const { router } = renderClients('/clienti')
    expect(await screen.findByText('La tua anagrafica inizia qui')).toBeInTheDocument()
    expect(
      screen.getByText('Aggiungi un cliente per conservare recapiti e note organizzative.'),
    ).toBeInTheDocument()
    // On a phone the empty state is the only "Nuovo cliente" (no floating "+" next to it).
    const buttons = screen.getAllByRole('button', { name: 'Nuovo cliente' })
    expect(buttons).toHaveLength(1)
    await user.click(buttons[0]!)
    await waitFor(() => {
      expect(router.state.location.search).toBe('?editor=new')
    })
    expect(await screen.findByRole('heading', { name: 'Nuovo cliente' })).toBeInTheDocument()
  })

  it('shows list and detail side by side on desktop, with the selected row marked', async () => {
    const user = userEvent.setup()
    renderClients('/clienti', { desktop: true })
    expect(await screen.findByText('Seleziona un cliente')).toBeInTheDocument()
    await screen.findAllByTestId('client-row')
    await user.click(rowOf('Martina Rossi'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Martina Rossi' })).toBeVisible()
    // The list stays on screen.
    expect(rows()).toHaveLength(12)
    expect(rowOf('Martina Rossi')).toHaveAttribute('aria-current', 'page')
  })

  it('shows the detail as its own page on mobile', async () => {
    const user = userEvent.setup()
    const { router } = renderClients('/clienti')
    await screen.findAllByTestId('client-row')
    await user.click(rowOf('Martina Rossi'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Martina Rossi' })).toBeVisible()
    expect(screen.queryAllByTestId('client-row')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Clienti' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/clienti')
    })
    expect(await screen.findAllByTestId('client-row')).toHaveLength(12)
  })

  it('each row has a WhatsApp shortcut that opens the chat directly', async () => {
    renderClients('/clienti')
    const link = await screen.findByRole('link', { name: 'Scrivi su WhatsApp a Martina Rossi' })
    expect(link).toHaveAttribute('href', 'https://wa.me/393331234567')
    expect(link).toHaveAttribute('target', '_blank')
    // Not nested in the row link.
    expect(rowOf('Martina Rossi')).not.toContainElement(link)
  })

  describe('"+" → Importa da WhatsApp', () => {
    afterEach(() => {
      Reflect.deleteProperty(navigator, 'contacts')
    })

    it('fills the new client from the chosen address-book contact', async () => {
      Object.defineProperty(navigator, 'contacts', {
        configurable: true,
        value: {
          select: vi
            .fn()
            .mockResolvedValue([
              { name: ['Ada Lovelace'], tel: ['+44 20 7946 0958', '347 000 1122'] },
            ]),
        },
      })
      const user = userEvent.setup()
      renderClients('/clienti')
      await user.click(await screen.findByRole('button', { name: 'Nuovo cliente' }))
      await user.click(await screen.findByRole('menuitem', { name: 'Importa da WhatsApp' }))
      const sheet = await screen.findByRole('dialog', { name: 'Importa da WhatsApp' })
      await user.click(within(sheet).getByRole('button', { name: 'Scegli il contatto' }))
      await user.click(await within(sheet).findByRole('button', { name: '347 000 1122' }))

      const editor = await screen.findByRole('dialog', { name: 'Nuovo cliente' })
      expect(within(editor).getByLabelText('Nome')).toHaveValue('Ada')
      expect(within(editor).getByLabelText('Cognome')).toHaveValue('Lovelace')
      expect(within(editor).getByLabelText('Telefono')).toHaveValue('347 000 1122')
    })

    it('fills the number copied from WhatsApp', async () => {
      const user = userEvent.setup()
      renderClients('/clienti')
      await user.click(await screen.findByRole('button', { name: 'Nuovo cliente' }))
      await user.click(await screen.findByRole('menuitem', { name: 'Importa da WhatsApp' }))
      const sheet = await screen.findByRole('dialog', { name: 'Importa da WhatsApp' })
      // jsdom: no Contact Picker, so only the clipboard is offered.
      expect(within(sheet).queryByRole('button', { name: 'Scegli il contatto' })).toBeNull()
      await navigator.clipboard.writeText('+39 347 000 1122')
      await user.click(within(sheet).getByRole('button', { name: 'Incolla il numero copiato' }))
      const editor = await screen.findByRole('dialog', { name: 'Nuovo cliente' })
      expect(within(editor).getByLabelText('Telefono')).toHaveValue('+39 347 000 1122')
      expect(within(editor).getByLabelText('Nome')).toHaveValue('')
    })
  })

  it('puts "Nuovo cliente" in a floating button on phones and in the header on desktop', async () => {
    const user = userEvent.setup()
    const { router, unmount } = renderClients('/clienti')
    const fab = await screen.findByRole('button', { name: 'Nuovo cliente' })
    expect(fab).toHaveClass('fixed')
    await user.click(fab)
    await user.click(await screen.findByRole('menuitem', { name: 'Nuovo cliente' }))
    await waitFor(() => {
      expect(router.state.location.search).toBe('?editor=new')
    })
    unmount()
    renderClients('/clienti', { desktop: true })
    expect(await screen.findByRole('button', { name: 'Nuovo cliente' })).not.toHaveClass('fixed')
  })
})
