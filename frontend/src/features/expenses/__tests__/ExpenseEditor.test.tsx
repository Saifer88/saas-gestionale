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
    expect(getDb().expenses).toHaveLength(16)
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
      expect(getDb().expenses).toHaveLength(16)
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
        'Sarà considerata il primo giorno di ogni mese, a partire dal mese indicato.',
      ),
    ).toBeInTheDocument()

    const warning = 'Le spese personali sono escluse dai riepiloghi economici (spese, EBIT, netto).'
    expect(within(dialog).queryByText(warning)).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('switch', { name: 'Spesa personale' }))
    expect(within(dialog).getByText(warning)).toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('Nome della spesa'), 'Palestra')
    await user.type(within(dialog).getByLabelText('Importo (€)'), '40')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitForClosed()
    expect(getDb().expenses.find((expense) => expense.name === 'Palestra')).toMatchObject({
      kind: 'RECURRING',
      personal: true,
      amountCents: 4000,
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

  it('does not open automatic fees', async () => {
    const fee = mockExpense('Commissione pagamento con carta')
    renderExpenses(`/spese?spesa=${fee.id}`)
    const dialog = await screen.findByRole('dialog', { name: 'Spesa' })
    expect(
      await within(dialog).findByText('Questa spesa non è disponibile o non è modificabile.'),
    ).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Salva' })).toBeDisabled()
  })
})
