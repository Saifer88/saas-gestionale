import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getDb, mutateDb } from '@/mocks/db'
import { todayLocalDate } from '@/lib/dates'
import { mockExpense, renderExpenses } from './helpers'

const AMOUNT_ERROR =
  'Importo non valido: usare al massimo due decimali, senza separatori delle migliaia.'

async function waitForClosed() {
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
}

async function openNew() {
  const view = renderExpenses('/spese?spesa=new')
  const dialog = await screen.findByRole('dialog', { name: 'Nuova spesa' })
  return { ...view, dialog }
}

describe('ExpenseEditor', () => {
  it('requires the name (Swift message)', async () => {
    const user = userEvent.setup()
    const { dialog } = await openNew()
    await user.type(within(dialog).getByLabelText('Importo (€)'), '10')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    expect(await within(dialog).findByText('Inserire il nome della spesa.')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Nome della spesa')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(getDb().expenses).toHaveLength(15)
  })

  it('rejects thousands separators and three decimals, then saves integer cents', async () => {
    const user = userEvent.setup()
    const { dialog } = await openNew()
    const amount = within(dialog).getByLabelText('Importo (€)')
    expect(amount).toHaveAttribute('inputmode', 'decimal')
    await user.type(within(dialog).getByLabelText('Nome della spesa'), '  Pesi  ')

    for (const invalid of ['1.250,00', '12,345']) {
      await user.clear(amount)
      await user.type(amount, invalid)
      await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
      expect(await within(dialog).findByText(AMOUNT_ERROR)).toBeInTheDocument()
      expect(amount).toHaveAttribute('aria-invalid', 'true')
      expect(getDb().expenses).toHaveLength(15)
    }

    await user.clear(amount)
    await user.type(amount, '12,5')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitForClosed()
    const created = getDb().expenses.find((expense) => expense.name === 'Pesi')
    expect(created).toMatchObject({
      amountCents: 1250,
      kind: 'ONE_TIME',
      personal: false,
      taxPayment: false,
      sourceKey: '',
      date: `${todayLocalDate()}T00:00:00`,
    })
    expect(Number.isInteger(created?.amountCents)).toBe(true)
  })

  it('switches the date label and footer with the kind, and warns about personal expenses', async () => {
    const user = userEvent.setup()
    const { dialog } = await openNew()
    expect(within(dialog).getByLabelText('Data spesa')).toHaveValue(todayLocalDate())
    expect(
      within(dialog).getByText('Spesa singola registrata nella data indicata.'),
    ).toBeInTheDocument()

    await user.click(within(dialog).getByRole('radio', { name: 'Ricorrente mensile' }))
    expect(within(dialog).getByLabelText('Attiva dal')).toBeInTheDocument()
    expect(within(dialog).queryByLabelText('Data spesa')).not.toBeInTheDocument()
    expect(
      within(dialog).getByText(
        'Sarà considerata il primo giorno di ogni mese, a partire dal mese indicato e fino alla data di fine, se presente.',
      ),
    ).toBeInTheDocument()

    const warning = 'Le spese personali sono escluse dai riepiloghi economici (spese, EBIT, netto).'
    expect(within(dialog).queryByText(warning)).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('radio', { name: 'Personali' }))
    expect(within(dialog).getByText(warning)).toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('Nome della spesa'), 'Palestra')
    await user.type(within(dialog).getByLabelText('Importo (€)'), '40')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitForClosed()
    expect(getDb().expenses.find((expense) => expense.name === 'Palestra')).toMatchObject({
      kind: 'RECURRING',
      personal: true,
      taxPayment: false,
      amountCents: 4000,
    })
  })

  it('selects Tasse as a one-time cash outflow, not a personal or business expense', async () => {
    const user = userEvent.setup()
    const { dialog } = await openNew()
    await user.type(within(dialog).getByLabelText('Nome della spesa'), 'Acconto INPS')
    await user.type(within(dialog).getByLabelText('Importo (€)'), '125')
    await user.click(within(dialog).getByRole('radio', { name: 'Tasse' }))

    expect(within(dialog).getByText('Una tantum')).toBeInTheDocument()
    expect(
      within(dialog).getByText(
        'Registrato come uscita effettiva nella data di pagamento: escluso dai costi dell’attività e sottratto dal bilancio personale.',
      ),
    ).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitForClosed()
    expect(mockExpense('Acconto INPS')).toMatchObject({
      kind: 'ONE_TIME',
      personal: false,
      taxPayment: true,
      amountCents: 12_500,
    })
  })

  it('PUT keeps the sourceKey and the time of day', async () => {
    const user = userEvent.setup()
    const software = mockExpense('Software gestionale')
    mutateDb((db) => {
      const target = db.expenses.find((expense) => expense.id === software.id)
      if (target) target.sourceKey = 'import:legacy:42'
    })
    renderExpenses(`/spese?spesa=${software.id}`)
    const dialog = await screen.findByRole('dialog', { name: 'Spesa' })
    const amount = await within(dialog).findByLabelText('Importo (€)')
    expect(amount).toHaveValue('29,00')
    expect(within(dialog).getByRole('radio', { name: 'Ricorrente mensile' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await user.clear(amount)
    await user.type(amount, '30')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitForClosed()
    expect(mockExpense('Software gestionale')).toEqual({
      ...software,
      sourceKey: 'import:legacy:42',
      amountCents: 3000,
    })
  })

  describe('end date', () => {
    async function fillRecurring() {
      const user = userEvent.setup()
      const { dialog } = await openNew()
      await user.type(within(dialog).getByLabelText('Nome della spesa'), 'Cloud')
      await user.type(within(dialog).getByLabelText('Importo (€)'), '10')
      await user.click(within(dialog).getByRole('radio', { name: 'Ricorrente mensile' }))
      return { user, dialog }
    }
    it('hides the end row for one-time expenses', async () => {
      await openNew()
      expect(screen.queryByRole('radio', { name: 'Mai' })).not.toBeInTheDocument()
    })
    it('"Mai" is the default and sends endDate null', async () => {
      const { user, dialog } = await fillRecurring()
      expect(within(dialog).getByRole('radio', { name: 'Mai' })).toHaveAttribute(
        'aria-checked',
        'true',
      )
      expect(within(dialog).queryByLabelText('Data di fine')).not.toBeInTheDocument()
      await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
      await waitForClosed()
      expect(mockExpense('Cloud')).toMatchObject({ kind: 'RECURRING', endDate: null })
    })
    it('"Fino al" sends the chosen date', async () => {
      const { user, dialog } = await fillRecurring()
      await user.click(within(dialog).getByRole('radio', { name: 'Fino al' }))
      const end = within(dialog).getByLabelText('Data di fine')
      expect(end).toHaveValue(todayLocalDate())
      await user.clear(end)
      await user.type(end, '2099-12-31')
      await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
      await waitForClosed()
      expect(mockExpense('Cloud').endDate).toBe('2099-12-31')
    })
    it('blocks an end before the start', async () => {
      const { user, dialog } = await fillRecurring()
      await user.click(within(dialog).getByRole('radio', { name: 'Fino al' }))
      const end = within(dialog).getByLabelText('Data di fine')
      await user.clear(end)
      await user.type(end, '2000-01-01')
      await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
      expect(
        await within(dialog).findByText(
          'La data di fine non può essere precedente alla data di inizio.',
        ),
      ).toBeInTheDocument()
      expect(getDb().expenses.some((e) => e.name === 'Cloud')).toBe(false)
    })
    it('editing an ended expense and choosing "Mai" sends null', async () => {
      const user = userEvent.setup()
      const software = mockExpense('Software gestionale')
      mutateDb((db) => {
        const target = db.expenses.find((expense) => expense.id === software.id)
        if (target) target.endDate = '2099-01-31'
      })
      renderExpenses(`/spese?spesa=${software.id}`)
      const dialog = await screen.findByRole('dialog', { name: 'Spesa' })
      expect(await within(dialog).findByLabelText('Data di fine')).toHaveValue('2099-01-31')
      await user.click(within(dialog).getByRole('radio', { name: 'Mai' }))
      await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
      await waitForClosed()
      expect(mockExpense('Software gestionale').endDate).toBeNull()
    })
  })
  it('does not open automatic fees', async () => {
    const fee = mockExpense('Commissione pagamento pacchetto')
    renderExpenses(`/spese?spesa=${fee.id}`)
    const dialog = await screen.findByRole('dialog', { name: 'Spesa' })
    expect(
      await within(dialog).findByText('Questa spesa non è disponibile o non è modificabile.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Salva' })).toBeDisabled()
  })
})
