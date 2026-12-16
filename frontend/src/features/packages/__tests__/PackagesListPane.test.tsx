import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mutateDb } from '@/mocks/db'
import { seedIds } from '@/mocks/seed'
import { renderPackages } from './helpers'

function rows() {
  return screen.getAllByTestId('package-row')
}

function chip(name: string) {
  return within(screen.getByRole('navigation', { name: 'Filtri dei pacchetti' })).getByRole(
    'link',
    { name },
  )
}

function rowOf(name: string) {
  const row = rows().find((item) => item.textContent.includes(name))
  if (!row) throw new Error(`row ${name} not found`)
  return row
}

describe('PackagesListPane', () => {
  it('sums the packages up on top and filters the list by what needs action', async () => {
    mutateDb((db) => {
      db.packages.find((p) => p.id === seedIds.packages.martina)!.paid = false
    })
    const user = userEvent.setup()
    renderPackages('/pacchetti')
    const summary = await screen.findByTestId('packages-summary')
    expect(summary).toHaveTextContent(/\d+lezioni ancora da fare/)
    const unpaid = within(summary).getByRole('link', { name: /Da pagare.*1 da pagare.*400\s€/ })
    await user.click(unpaid)
    await waitFor(() => {
      expect(rows()).toHaveLength(1)
    })
    expect(rows()[0]).toHaveTextContent('Martina Rossi')
    expect(unpaid).toHaveAttribute('aria-current', 'true')
    // Same filter as the chip: one choice at a time, "Attivi" no longer selected.
    expect(chip('Da pagare')).toHaveAttribute('aria-current', 'page')
    expect(chip('Attivi')).not.toHaveAttribute('aria-current')
    await user.click(unpaid)
    await waitFor(() => {
      expect(rows().length).toBeGreaterThan(1)
    })
    expect(chip('Attivi')).toHaveAttribute('aria-current', 'page')
  })

  it('marks an unpaid package next to its price, like an unpaid lesson', async () => {
    mutateDb((db) => {
      db.packages.find((p) => p.id === seedIds.packages.martina)!.paid = false
    })
    renderPackages('/pacchetti')
    await screen.findAllByTestId('package-row')
    const martina = rowOf('Martina Rossi')
    expect(within(martina).getByText('Da pagare')).toBeVisible()
    expect(martina).toHaveTextContent('Pacchetto da pagare')
    expect(rowOf('Federica Mancini')).not.toHaveTextContent('Da pagare')
  })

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
    expect(martina).toHaveTextContent(/Acquisto\s?\d.+400,00\s€/)
    // Lessons left on the agenda's pill; lessons bought next to the price, as package data.
    expect(
      within(martina).getByTestId('session-package').querySelector('[aria-hidden="true"]'),
    ).toHaveTextContent(/^6$/)
    expect(martina).toHaveTextContent(/400,00\s€10 lezioni/)
    // No expiry: no expiry line at all.
    expect(martina).not.toHaveTextContent('Valido fino')
    expect(within(martina).getByTestId('package-usage').querySelectorAll('[data-slot]')).toHaveLength(
      10,
    )
    expect(within(martina).queryByText('Esaurito')).not.toBeInTheDocument()

    const andrea = rowOf('Andrea Bruno')
    expect(andrea).toHaveTextContent('0 lezioni rimaste su 5')
    expect(within(andrea).getByText('Esaurito')).toBeInTheDocument()

    const niccolo = rowOf('Niccolò Zanardelli')
    expect(within(niccolo).getByText('Scaduto')).toBeInTheDocument()
    expect(niccolo).toHaveTextContent(/Valido fino al \d/)
    expect(niccolo).toHaveTextContent('Posturale · archiviato')

    const giulia = rowOf('Giulia Esposito')
    expect(giulia).toHaveTextContent('A tempo')
    expect(within(giulia).queryByTestId('package-usage')).not.toBeInTheDocument()
    expect(rowOf('Federica Mancini')).toHaveTextContent('9 lezioni rimaste su 10')
    expect(screen.getByText('7 pacchetti')).toBeInTheDocument()
  })

  it('"Attivi" is the default filter and hides exhausted and expired packages', async () => {
    const user = userEvent.setup()
    const { router } = renderPackages('/pacchetti')
    await screen.findAllByTestId('package-row')
    expect(chip('Attivi')).toHaveAttribute('aria-current', 'page')
    expect(rows()).toHaveLength(5)
    const names = rows().map((row) => row.querySelector('p')?.textContent)
    expect(names).not.toContain('Andrea Bruno')
    expect(names).not.toContain('Niccolò Zanardelli')
    expect(router.state.location.search).toBe('')
    // "Tutti": every package, kept in the URL and in the detail links.
    await user.click(chip('Tutti'))
    await waitFor(() => {
      expect(rows()).toHaveLength(7)
    })
    expect(router.state.location.search).toBe('?disponibili=0')
    expect(rowOf('Martina Rossi')).toHaveAttribute(
      'href',
      `/pacchetti/${seedIds.packages.martina}?disponibili=0`,
    )
  })

  it('shows the client filter from a link as a removable chip, and searches by name or service', async () => {
    // Eight packages: the search shows up, like in Spese.
    mutateDb((db) => {
      db.packages.push({ ...db.packages.find((p) => p.id === seedIds.packages.martina)!, id: 'extra' })
    })
    const user = userEvent.setup()
    const { router } = renderPackages(`/pacchetti?disponibili=0&cliente=${seedIds.clients.andrea}`)
    await screen.findAllByTestId('package-row')
    expect(rows()).toHaveLength(1)
    // The filters can also hide everything: Swift empty state.
    await user.click(chip('Attivi'))
    expect(await screen.findByRole('heading', { name: 'Nessun pacchetto' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mostra i pacchetti di tutti i clienti' }))
    await waitFor(() => {
      expect(rows()).toHaveLength(6)
    })
    expect(router.state.location.search).toBe('')

    await user.click(chip('Tutti'))
    await user.type(await screen.findByRole('searchbox', { name: 'Cerca cliente o servizio' }), 'pilat')
    await waitFor(() => {
      expect(rows().every((row) => row.textContent.includes('Pilates'))).toBe(true)
    })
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
