import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { getDb } from '@/mocks/db'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { mockService, renderServices } from './helpers'

const PRICE_ERROR =
  'Importo non valido: usare al massimo due decimali, senza separatori delle migliaia.'

/** Opens the editor at `path` and waits for the form (edit mode loads the list first). */
async function openEditor(path: string, title: string) {
  renderServices(path)
  const dialog = await screen.findByRole('dialog', { name: title })
  await within(dialog).findByLabelText('Nome')
  return dialog
}

async function waitForClosed() {
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
}

const rateGroups = (dialog: HTMLElement) => within(dialog).getAllByTestId('rate-fields')
const rateGroup = (dialog: HTMLElement, n: number) =>
  within(dialog).getByRole('group', { name: `Tariffa ${String(n)}` })

describe('ServiceEditor', () => {
  it('validates with the Swift messages before saving', async () => {
    const user = userEvent.setup()
    const dialog = await openEditor('/servizi?servizio=new', 'Nuovo servizio')
    const first = rateGroup(dialog, 1)
    expect(within(first).getByText('Predefinita')).toBeInTheDocument()
    expect(within(first).getByLabelText('Nome tariffa')).toHaveValue('Standard')
    expect(within(first).queryByRole('button', { name: 'Rimuovi tariffa' })).not.toBeInTheDocument()

    await user.type(within(first).getByLabelText('Prezzo per persona (€)'), '1.250,00')
    await user.click(within(dialog).getByRole('button', { name: 'Aggiungi tariffa' }))
    const second = rateGroup(dialog, 2)
    expect(within(second).getByLabelText('Nome tariffa')).toHaveFocus()
    await user.type(within(second).getByLabelText('Nome tariffa'), 'standard')
    await user.type(within(second).getByLabelText('Prezzo per persona (€)'), '10')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))

    expect(await within(dialog).findByText('Inserire il nome del servizio.')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Nome')).toHaveFocus()
    expect(within(first).getByText(PRICE_ERROR)).toBeInTheDocument()
    expect(
      within(second).getByText(
        'Esiste già una tariffa con questo nome: i nomi devono essere distinti.',
      ),
    ).toBeInTheDocument()
    expect(getDb().services).toHaveLength(3)
  })

  it('creates a service with two rates in integer cents and their durations', async () => {
    const user = userEvent.setup()
    const dialog = await openEditor('/servizi?servizio=new', 'Nuovo servizio')
    await user.type(within(dialog).getByLabelText('Nome'), '  Yoga  ')
    // Service duration 60 → 70: the first rate follows it.
    const increase = within(dialog).getAllByRole('button', { name: 'Aumenta di 5 minuti' })[0]
    if (!increase) throw new Error('no stepper')
    await user.click(increase)
    await user.click(increase)
    expect(within(dialog).getByLabelText('Durata (minuti)')).toHaveValue('70')
    const first = rateGroup(dialog, 1)
    expect(within(first).getByLabelText('Durata lezione (minuti)')).toHaveValue('70')
    await user.type(within(first).getByLabelText('Prezzo per persona (€)'), '20')

    await user.click(within(dialog).getByRole('button', { name: 'Aggiungi tariffa' }))
    const second = rateGroup(dialog, 2)
    await user.type(within(second).getByLabelText('Nome tariffa'), 'Coppia')
    await user.type(within(second).getByLabelText('Prezzo per persona (€)'), '35,5')
    const duration = within(second).getByLabelText('Durata lezione (minuti)')
    await user.clear(duration)
    await user.type(duration, '90{Enter}')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitForClosed()

    const created = mockService('Yoga')
    expect(created).toMatchObject({
      durationMinutes: 70,
      archived: false,
      description: '',
      colorHex: '',
    })
    expect(
      created.rates.map((r) => [r.name, r.priceCents, r.durationMinutes, r.sortOrder]),
    ).toEqual([
      ['Standard', 2000, 70, 0],
      ['Coppia', 3550, 90, 1],
    ])
    expect(await screen.findByRole('heading', { name: 'Yoga' })).toBeInTheDocument()
  })

  it('edits rates: rename, price, remove = archive, restore an archived rate', async () => {
    const user = userEvent.setup()
    const dialog = await openEditor(
      `/servizi?servizio=${seedIds.services.pilates}`,
      'Modifica servizio',
    )
    expect(rateGroups(dialog)).toHaveLength(2)
    const archivedRow = within(dialog).getByTestId('archived-rate')
    expect(archivedRow).toHaveTextContent('Promo lancio')
    expect(archivedRow).toHaveTextContent('10,00 €')

    const first = rateGroup(dialog, 1)
    const price = within(first).getByLabelText('Prezzo per persona (€)')
    expect(price).toHaveValue('15,00')
    await user.clear(price)
    await user.type(price, '16')
    await user.click(within(rateGroup(dialog, 2)).getByRole('button', { name: 'Rimuovi tariffa' }))
    expect(rateGroups(dialog)).toHaveLength(1)
    expect(within(dialog).getAllByTestId('archived-rate')).toHaveLength(2)
    await user.click(
      within(dialog).getByRole('button', { name: 'Ripristina la tariffa Promo lancio' }),
    )
    expect(within(rateGroup(dialog, 2)).getByLabelText('Nome tariffa')).toHaveValue('Promo lancio')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitForClosed()

    const rates = Object.fromEntries(mockService('Pilates').rates.map((r) => [r.id, r]))
    expect(rates[seedIds.rates.pilatesGroup]).toMatchObject({
      priceCents: 1600,
      archived: false,
      sortOrder: 0,
    })
    expect(rates[seedIds.rates.pilatesOld]).toMatchObject({ archived: false, sortOrder: 1 })
    // Removed = archived, never deleted.
    expect(rates[seedIds.rates.pilatesSingle]).toMatchObject({ archived: true })
    expect(mockService('Pilates').rates).toHaveLength(3)
  })

  it('asks before discarding changes', async () => {
    const user = userEvent.setup()
    const dialog = await openEditor(
      `/servizi?servizio=${seedIds.services.personal}`,
      'Modifica servizio',
    )
    await user.type(within(dialog).getByLabelText('Nome'), ' plus')
    await user.click(within(dialog).getByRole('button', { name: 'Annulla' }))
    expect(
      await screen.findByRole('alertdialog', { name: 'Annullare le modifiche?' }),
    ).toBeInTheDocument()
  })

  it('restores an archived service from the editor', async () => {
    const user = userEvent.setup()
    const dialog = await openEditor(
      `/servizi?archiviati=1&servizio=${seedIds.services.postural}`,
      'Modifica servizio',
    )
    expect(within(dialog).getByTestId('service-archived-banner')).toHaveTextContent(
      'Servizio archiviato',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Ripristina servizio' }))
    await waitFor(() => {
      expect(mockService('Posturale').archived).toBe(false)
    })
    await waitFor(() => {
      expect(within(dialog).queryByTestId('service-archived-banner')).not.toBeInTheDocument()
    })
    expect(within(dialog).getByRole('button', { name: 'Archivia servizio' })).toBeInTheDocument()
  })

  it('saves the service and its rates in one request; a failure saves nothing and the retry creates once', async () => {
    const user = userEvent.setup()
    let failures = 1
    let requests = 0
    server.use(
      http.post('*/api/services', () => {
        requests += 1
        if (failures <= 0) return undefined
        failures -= 1
        return HttpResponse.json(
          {
            status: 500,
            error: 'Internal Server Error',
            message: 'boom',
            details: [],
            timestamp: '',
          },
          { status: 500 },
        )
      }),
    )
    const dialog = await openEditor('/servizi?servizio=new', 'Nuovo servizio')
    await user.type(within(dialog).getByLabelText('Nome'), 'Yoga')
    await user.type(within(rateGroup(dialog, 1)).getByLabelText('Prezzo per persona (€)'), '20')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    expect(await within(dialog).findByText('Salvataggio non riuscito')).toBeInTheDocument()
    expect(within(dialog).queryByText(/Alcune modifiche/)).not.toBeInTheDocument()
    expect(getDb().services.filter((s) => s.name === 'Yoga')).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitForClosed()
    expect(requests).toBe(2)
    const yoga = getDb().services.filter((s) => s.name === 'Yoga')
    expect(yoga).toHaveLength(1)
    expect(yoga[0]?.rates.map((r) => [r.name, r.priceCents])).toEqual([['Standard', 2000]])
  })
})
