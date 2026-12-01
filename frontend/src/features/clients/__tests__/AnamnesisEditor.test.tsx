import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getClient, updateClient } from '@/api/clients'
import { seedIds } from '@/mocks/seed'
import { MAX_ATTACHMENT_BYTES, parseAnamnesis } from '../domain/anamnesis'
import { mockClient, renderClients } from './helpers'

const { clients } = seedIds

describe('AnamnesisEditor', () => {
  it('saves a new version in the Swift JSON format', async () => {
    const user = userEvent.setup()
    const { router } = renderClients(`/clienti/${clients.chiara}`, { desktop: true })
    await screen.findByText('Nessuna anamnesi inserita.')
    await user.click(screen.getByRole('button', { name: 'Nuova anamnesi' }))
    const dialog = await screen.findByRole('dialog', { name: 'Anamnesi' })
    expect(router.state.location.search).toBe('?anamnesi=new')
    // No delete for a version that is not saved yet.
    expect(
      within(dialog).queryByRole('button', { name: 'Elimina questa anamnesi' }),
    ).not.toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('Titolo (facoltativo)'), 'Prima visita')
    await user.type(within(dialog).getByLabelText('Altezza'), '170')
    await user.click(within(dialog).getByRole('switch', { name: 'Fumi?' }))
    await user.type(
      within(dialog).getByLabelText('Motivazione che ti spinge ad allenarti'),
      'Stare meglio  ',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))

    await waitFor(() => {
      expect(mockClient(clients.chiara).anamnesis).not.toBe('')
    })
    const raw = mockClient(clients.chiara).anamnesis
    expect(raw).toMatch(
      /^\[\{"attachments":\[\],"date":[\d.]+,"id":"[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[0-9A-F]{4}-[0-9A-F]{12}","title":"Prima visita","values":\{"height":"170","motivation":"Stare meglio","smoking":"true"\}\}\]$/,
    )
    expect(await screen.findByText('Anamnesi salvata')).toBeInTheDocument()
    const section = screen.getByTestId('client-section-anamnesis')
    expect(await within(section).findByText('Prima visita')).toBeInTheDocument()
  })

  it('edits an existing version keeping the other one untouched', async () => {
    const user = userEvent.setup()
    const before = parseAnamnesis(mockClient(clients.martina).anamnesis)
    renderClients(`/clienti/${clients.martina}`, { desktop: true })
    await user.click(await screen.findByRole('button', { name: /^Prima valutazione/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Anamnesi' })
    const weight = within(dialog).getByLabelText(/Peso attuale/)
    expect(weight).toHaveValue('64')
    expect(within(dialog).getByRole('switch', { name: 'Fumi?' })).toBeChecked()
    await user.clear(weight)
    await user.type(weight, '63')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))

    await waitFor(() => {
      expect(parseAnamnesis(mockClient(clients.martina).anamnesis)[1]?.values.currentWeight).toBe(
        '63',
      )
    })
    const after = parseAnamnesis(mockClient(clients.martina).anamnesis)
    expect(after[0]).toEqual(before[0])
    expect(after[1]).toEqual({
      ...before[1],
      values: { ...before[1]!.values, currentWeight: '63' },
    })
  })

  it('deletes a version from the editor after confirmation', async () => {
    const user = userEvent.setup()
    renderClients(`/clienti/${clients.martina}`, { desktop: true })
    await user.click(await screen.findByRole('button', { name: /^Prima valutazione/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Anamnesi' })
    await user.click(within(dialog).getByRole('button', { name: 'Elimina questa anamnesi' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Eliminare questa anamnesi?' })
    expect(confirm).toHaveTextContent(
      "La versione verrà rimossa. Le altre restano invariate. L'azione non è reversibile.",
    )
    await user.click(within(confirm).getByRole('button', { name: 'Elimina' }))
    await waitFor(() => {
      expect(parseAnamnesis(mockClient(clients.martina).anamnesis)).toHaveLength(1)
    })
    expect(parseAnamnesis(mockClient(clients.martina).anamnesis)[0]?.title).toBe(
      'Controllo trimestrale',
    )
    expect(await screen.findByText('Anamnesi eliminata')).toBeInTheDocument()
  })

  it('deletes a version from the detail list', async () => {
    const user = userEvent.setup()
    renderClients(`/clienti/${clients.martina}`)
    const section = await screen.findByTestId('client-section-anamnesis')
    await user.click(
      within(section).getByRole('button', { name: /^Elimina Controllo trimestrale/ }),
    )
    const confirm = await screen.findByRole('alertdialog', { name: 'Eliminare questa anamnesi?' })
    expect(confirm).toHaveTextContent('La versione selezionata verrà rimossa.')
    await user.click(within(confirm).getByRole('button', { name: 'Elimina' }))
    await waitFor(() => {
      expect(within(section).getAllByTestId('anamnesis-version')).toHaveLength(1)
    })
    expect(parseAnamnesis(mockClient(clients.martina).anamnesis)[0]?.title).toBe(
      'Prima valutazione',
    )
  })

  it('rejects attachments over 25 MB and accepts smaller ones', async () => {
    const user = userEvent.setup()
    renderClients(`/clienti/${clients.chiara}?anamnesi=new`, { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Anamnesi' })
    const input = within(dialog).getByTestId('anamnesis-file-input')

    const big = new File(['x'], 'risonanza.pdf', { type: 'application/pdf' })
    Object.defineProperty(big, 'size', { value: MAX_ATTACHMENT_BYTES + 1 })
    const small = new File([new Uint8Array([1, 2, 3])], 'referto.pdf', {
      type: 'application/pdf',
    })
    await user.upload(input, [big, small])

    expect(
      await within(dialog).findByText('risonanza.pdf: il file supera il limite di 25 MB.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByText('referto.pdf')).toBeInTheDocument()
    expect(within(dialog).queryByText('risonanza.pdf')).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitFor(() => {
      expect(parseAnamnesis(mockClient(clients.chiara).anamnesis)[0]?.attachments).toEqual([
        expect.objectContaining({ fileName: 'referto.pdf', data: 'AQID' }),
      ])
    })
  })

  it('shows the legacy free text read-only', async () => {
    renderClients(`/clienti/${clients.niccolo}`, { desktop: true })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /^Anamnesi/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Anamnesi' })
    expect(within(dialog).getByText('Nota precedente (testo libero)')).toBeInTheDocument()
    expect(dialog).toHaveTextContent('Mal di schiena ricorrente')
  })

  it('keeps a stale draft open without overwriting the newer profile', async () => {
    const user = userEvent.setup()
    renderClients(`/clienti/${clients.chiara}?anamnesi=new`, { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Anamnesi' })
    await user.type(within(dialog).getByLabelText('Altezza'), '170')
    const client = await getClient(clients.chiara)
    await updateClient(
      client.id,
      {
        firstName: client.firstName,
        lastName: client.lastName,
        phone: '12345',
      },
      client.revision,
    )
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))

    expect(await within(dialog).findByText(/La scheda cliente è stata modificata/)).toBeVisible()
    expect(within(dialog).getByLabelText('Altezza')).toHaveValue('170')
    expect(mockClient(client.id)).toMatchObject({ phone: '12345', anamnesis: '' })
  })
})
