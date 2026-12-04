import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mutateDb } from '@/mocks/db'
import { mockService, renderServices } from './helpers'

const cardNames = () =>
  screen
    .queryAllByTestId('service-card')
    .map((card) => within(card).getByRole('heading').textContent)

const cardOf = (name: string) => {
  const card = screen
    .getAllByTestId('service-card')
    .find((item) => within(item).queryByRole('heading', { name }) !== null)
  if (!card) throw new Error(`no card ${name}`)
  return card
}

describe('ServicesPage', () => {
  it.each([true, false])(
    'lists the read-only import service only with usable lessons (usable: %s)',
    async (usable) => {
      const original = mockService('Personal training')
      mutateDb((db) => {
        db.services.push({
          ...original,
          id: 'legacy',
          name: 'Pacchetto importato',
          importedPackagesOnly: true,
        })
        const pkg = db.packages.find((p) => p.kind === 'LESSONS')
        if (!pkg) throw new Error('Missing lesson package fixture')
        pkg.serviceId = 'legacy'
        pkg.purchasedOn = '2020-01-01T10:00:00'
        pkg.expiresOn = usable ? null : '2020-01-31T23:59:59'
        pkg.capacity = 20
      })
      renderServices()
      await screen.findByRole('heading', { name: 'Personal training' })
      expect(cardNames().includes('Pacchetto importato')).toBe(usable)
      if (usable)
        expect(within(cardOf('Pacchetto importato')).queryByRole('button')).not.toBeInTheDocument()
    },
  )

  it('lists active services by name with duration and active rates', async () => {
    renderServices()
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Servizi e tariffe' }),
    ).toBeVisible()
    await waitFor(() => {
      expect(cardNames()).toEqual(['Personal training', 'Pilates'])
    })
    const pilates = cardOf('Pilates')
    expect(within(pilates).getByText('50 minuti · tariffe per persona')).toBeInTheDocument()
    expect(within(pilates).getByText('Lezione di gruppo')).toBeInTheDocument()
    expect(within(pilates).getByText('15,00 €')).toBeInTheDocument()
    expect(within(pilates).getByText('45,00 €')).toBeInTheDocument()
    // The archived "Promo lancio" rate is history only.
    expect(within(pilates).queryByText('Promo lancio')).not.toBeInTheDocument()
    // A rate shorter than the service shows its own duration.
    expect(within(cardOf('Personal training')).getByText(/· 45 min/)).toBeInTheDocument()
    expect(
      screen.getByText(
        /Ogni servizio può avere più tariffe per persona\. La prima è quella predefinita/,
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Servizi visualizzati: 2')).toBeInTheDocument()
  })

  it('shows archived services with the switch, and searches ignoring case and accents', async () => {
    const user = userEvent.setup()
    renderServices()
    await waitFor(() => {
      expect(cardNames()).toHaveLength(2)
    })
    await user.click(screen.getByRole('switch', { name: 'Mostra anche i servizi archiviati' }))
    expect(cardNames()).toEqual(['Personal training', 'Pilates', 'Posturale'])
    expect(within(cardOf('Posturale')).getByText('Archiviato')).toBeInTheDocument()

    const search = screen.getByRole('searchbox', { name: 'Cerca servizi' })
    await user.type(search, 'PÌLA')
    expect(cardNames()).toEqual(['Pilates'])
    await user.clear(search)
    await user.type(search, 'yoga')
    expect(screen.getByText('Nessun risultato')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancella ricerca' }))
    expect(cardNames()).toHaveLength(3)
  })

  it('shows the Swift empty state when there are no services', async () => {
    mutateDb((db) => {
      db.services = []
    })
    renderServices()
    expect(await screen.findByText('Nessun servizio')).toBeInTheDocument()
    expect(screen.getByText('Crea un servizio e le sue tariffe.')).toBeInTheDocument()
    // Header "+" and the empty-state button.
    expect(screen.getAllByRole('button', { name: /Nuovo servizio/ })).toHaveLength(2)
  })

  it('tapping a card opens its editor', async () => {
    const user = userEvent.setup()
    renderServices()
    await waitFor(() => {
      expect(cardNames()).toHaveLength(2)
    })
    await user.click(within(cardOf('Pilates')).getByRole('button', { name: 'Pilates' }))
    const dialog = await screen.findByRole('dialog', { name: 'Modifica servizio' })
    expect(within(dialog).getByLabelText('Nome')).toHaveValue('Pilates')
  })

  it('archives from the editor with an undo toast, without deleting anything', async () => {
    const user = userEvent.setup()
    const id = mockService('Pilates').id
    renderServices(`/servizi?servizio=${id}`)
    const dialog = await screen.findByRole('dialog', { name: 'Modifica servizio' })
    await user.click(await within(dialog).findByRole('button', { name: 'Archivia servizio' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(await screen.findByText('Servizio archiviato')).toBeInTheDocument()
    await waitFor(() => {
      expect(mockService('Pilates').archived).toBe(true)
    })
    expect(cardNames()).toEqual(['Personal training'])

    await user.click(screen.getByRole('button', { name: 'Annulla' }))
    await waitFor(() => {
      expect(mockService('Pilates').archived).toBe(false)
    })
    await waitFor(() => {
      expect(cardNames()).toEqual(['Personal training', 'Pilates'])
    })
  })
})
