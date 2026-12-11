import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { seedIds } from '@/mocks/seed'
import { renderPackages } from './helpers'

function rows() {
  return screen.getAllByTestId('package-row')
}

function rowOf(name: string) {
  const row = rows().find((item) => item.textContent.includes(name))
  if (!row) throw new Error(`row ${name} not found`)
  return row
}

describe('PackagesListPane', () => {
  it('lists every package, newest purchase first, with residue, expiry and badges', async () => {
    renderPackages('/pacchetti?disponibili=0')
    await screen.findAllByTestId('package-row')
    expect(rows().map((row) => row.querySelector('p')?.textContent)).toEqual([
      'Sofia Gallo',
      'Matteo Conti',
      'Federica Mancini',
      'Giulia Esposito',
      'Martina Rossi',
      'Andrea Bruno',
      'Niccolò Zanardelli',
    ])
    const martina = rowOf('Martina Rossi')
    expect(martina).toHaveTextContent('6 lezioni rimaste su 10')
    expect(martina).not.toHaveTextContent('Pacchetto pagato')
    expect(martina).toHaveTextContent('Personal training')
    expect(martina).toHaveTextContent(/Acquisto .+ · 400,00\s€/)
    expect(martina).toHaveTextContent('Senza scadenza')
    expect(within(martina).queryByText('Esaurito')).not.toBeInTheDocument()

    const andrea = rowOf('Andrea Bruno')
    expect(andrea).toHaveTextContent('0 lezioni rimaste su 5')
    expect(within(andrea).getByText('Esaurito')).toBeInTheDocument()

    const niccolo = rowOf('Niccolò Zanardelli')
    expect(within(niccolo).getByText('Scaduto')).toBeInTheDocument()
    expect(niccolo).toHaveTextContent(/Scadenza: .+ \(compresa\)/)
    expect(niccolo).toHaveTextContent('Posturale · archiviato')

    expect(rowOf('Giulia Esposito')).toHaveTextContent('A tempo')
    expect(rowOf('Federica Mancini')).toHaveTextContent('9 lezioni rimaste su 10')
    expect(screen.getByText('7 pacchetti')).toBeInTheDocument()
  })

  it('"Attivi" is on by default and hides exhausted and expired packages', async () => {
    const user = userEvent.setup()
    const { router } = renderPackages('/pacchetti')
    await screen.findAllByTestId('package-row')
    expect(screen.getByRole('switch', { name: 'Attivi' })).toBeChecked()
    expect(rows()).toHaveLength(5)
    const names = rows().map((row) => row.querySelector('p')?.textContent)
    expect(names).not.toContain('Andrea Bruno')
    expect(names).not.toContain('Niccolò Zanardelli')
    expect(router.state.location.search).toBe('')
    // Off: every package, kept in the URL and in the detail links.
    await user.click(screen.getByRole('switch', { name: 'Attivi' }))
    expect(rows()).toHaveLength(7)
    expect(router.state.location.search).toBe('?disponibili=0')
    expect(rowOf('Martina Rossi')).toHaveAttribute(
      'href',
      `/pacchetti/${seedIds.packages.martina}?disponibili=0`,
    )
  })

  it('filters by client and clears back to "Tutti i clienti"', async () => {
    const user = userEvent.setup()
    const { router } = renderPackages('/pacchetti?disponibili=0')
    await screen.findAllByTestId('package-row')
    const client = screen.getByRole('combobox', { name: 'Cliente' })
    expect(client).toHaveAttribute('placeholder', 'Tutti i clienti')
    await user.type(client, 'andrea')
    await user.click(await screen.findByRole('option', { name: /Andrea Bruno/ }))
    expect(rows()).toHaveLength(1)
    expect(router.state.location.search).toBe(`?disponibili=0&cliente=${seedIds.clients.andrea}`)
    // The filter can also hide everything: Swift empty state.
    await user.click(screen.getByRole('switch', { name: 'Attivi' }))
    expect(screen.getByRole('heading', { name: 'Nessun pacchetto' })).toBeInTheDocument()
    expect(
      screen.getByText('Assegna un pacchetto oppure modifica il filtro per consultare lo storico.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('switch', { name: 'Attivi' }))
    await user.click(screen.getByRole('button', { name: 'Mostra i pacchetti di tutti i clienti' }))
    expect(rows()).toHaveLength(7)
    expect(router.state.location.search).toBe('?disponibili=0')
  })

  it('"+" opens the purchase editor directly on a lesson package, without a menu', async () => {
    const user = userEvent.setup()
    const { router } = renderPackages('/pacchetti')
    await screen.findAllByTestId('package-row')
    await user.click(screen.getAllByRole('button', { name: 'Assegna pacchetto' })[0]!)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    const dialog = await screen.findByRole('dialog', { name: 'Assegna pacchetto' })
    await waitFor(() => {
      expect(within(dialog).getByRole('radio', { name: 'A lezioni' })).toBeChecked()
    })
    expect(router.state.location.search).toBe('?pacchetto=new&tipo=lezioni')
    await user.click(within(dialog).getByRole('radio', { name: 'A tempo' }))
    expect(within(dialog).getByRole('radio', { name: 'A tempo' })).toBeChecked()
  })
})
