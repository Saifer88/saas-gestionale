import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getDb, mutateDb } from '@/mocks/db'
import { mockExpense, renderExpenses } from './helpers'

const rowOf = (name: string) => {
  const row = screen
    .getAllByTestId('expense-row')
    .find((item) => within(item).queryByText(name) !== null)
  if (!row) throw new Error(`no row ${name}`)
  return row
}

const rowNames = () =>
  screen
    .queryAllByTestId('expense-row')
    .map((row) => row.querySelector('[data-expense-name]')?.textContent)

describe('ExpensesPage', () => {
  it('shows totals and the two sections, newest first', async () => {
    renderExpenses()
    const recurring = await screen.findByRole('region', { name: 'Ricorrenti mensili' })
    expect(
      within(recurring)
        .getAllByTestId('expense-row')
        .map((row) => row.textContent),
    ).toEqual([
      expect.stringContaining('Software gestionale'),
      expect.stringContaining('Abbonamento telefono'),
      expect.stringContaining('Affitto studio'),
    ])
    expect(within(recurring).getAllByText(/^Dal /)).toHaveLength(3)
    const oneTime = screen.getByRole('region', { name: 'Una tantum' })
    expect(within(oneTime).getAllByTestId('expense-row')).toHaveLength(14)
    expect(within(oneTime).getAllByText('Commissione Carta · pacchetto')).toHaveLength(3)
    expect(within(oneTime).getAllByTestId('expense-row')[0]).toHaveTextContent(
      'Detersivi e igienizzanti',
    )
    const totals = screen.getByRole('region', { name: 'Riepilogo spese' })
    expect(within(totals).getByText('Spese attività')).toBeInTheDocument()
    expect(within(totals).getByText('Spese personali')).toBeInTheDocument()
    expect(
      within(totals).getByRole('button', { name: 'Informazioni: Riepilogo spese' }),
    ).toBeInTheDocument()
  })

  it('shows the end date of an ended recurring expense', async () => {
    const rent = mockExpense('Affitto studio')
    mutateDb((db) => {
      const target = db.expenses.find((expense) => expense.id === rent.id)
      if (target) target.endDate = '2025-12-31'
    })
    renderExpenses()
    const recurring = await screen.findByRole('region', { name: 'Ricorrenti mensili' })
    expect(within(recurring).getByText(/^Dal .* al 31 dicembre 2025$/)).toBeInTheDocument()
  })

  it('reconciles year-to-month movements with the total and restores the unfiltered list', async () => {
    const user = userEvent.setup()
    const template = mockExpense('Tappetini pilates')
    mutateDb((db) => {
      db.expenses = [
        {
          ...template,
          id: 'rent',
          name: 'Canone',
          kind: 'RECURRING',
          date: '2024-12-29T12:00:00',
          endDate: '2025-03-15',
          amountCents: 5000,
        },
        {
          ...template,
          id: 'last',
          name: 'Ultimo giorno',
          date: '2025-03-31T23:59:59',
          amountCents: 1200,
        },
        { ...template, id: 'later', name: 'Mese dopo', date: '2025-04-01T00:00:00' },
        {
          ...template,
          id: 'personal',
          name: 'Privata',
          date: '2025-03-01T00:00:00',
          personal: true,
        },
      ]
      db.packages = []
    })
    renderExpenses('/spese?mese=2025-03&periodo=year&categoria=business')
    await screen.findByText('Ultimo giorno')
    expect(rowNames()).toEqual(['Canone', 'Ultimo giorno'])
    expect(rowOf('Canone')).toHaveTextContent('3 mensilità nel periodo')
    expect(rowOf('Canone')).toHaveTextContent('150,00')
    expect(screen.getByTestId('expense-totals-business-year')).toHaveTextContent('162,00')
    await user.click(within(screen.getByTestId('expense-totals-personal-month')).getByRole('link'))
    expect(rowNames()).toEqual(['Privata'])
    await user.click(within(screen.getByTestId('expense-totals-tax-month')).getByRole('link'))
    expect(screen.getByText('Nessun movimento per questa categoria nel periodo.')).toBeVisible()
    await user.click(screen.getByRole('link', { name: 'Mostra tutti i movimenti' }))
    expect(rowNames()).toContain('Mese dopo')
  })

  it('limits annual net expense details to the specified day', async () => {
    const template = mockExpense('Tappetini pilates')
    mutateDb((db) => {
      db.expenses = [
        {
          ...template,
          id: 'before',
          name: 'Fino al giorno',
          date: '2025-03-15T23:59:00',
          amountCents: 1200,
        },
        {
          ...template,
          id: 'after',
          name: 'Giorno successivo',
          date: '2025-03-16T00:00:00',
          amountCents: 900,
        },
      ]
      db.packages = []
    })
    renderExpenses('/spese?mese=2025-01&periodo=year&categoria=business&fino=2025-03-15')
    await screen.findByText('Fino al giorno')
    expect(screen.queryByText('Giorno successivo')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Dal 1° gennaio al 15 marzo 2025/ })).toBeVisible()
    expect(screen.getByTestId('expense-totals-business-year')).toHaveTextContent('12,00')
  })

  it('shows an accessible category icon before each expense description', async () => {
    mutateDb((db) => {
      db.expenses.push(
        {
          ...mockExpense('Tappetini pilates'),
          id: 'personal-example',
          name: 'Spesa privata',
          personal: true,
        },
        {
          ...mockExpense('Tappetini pilates'),
          id: 'tax-example',
          name: 'Acconto INPS',
          taxPayment: true,
        },
      )
    })
    renderExpenses()
    await screen.findByText('Acconto INPS')
    for (const [name, category] of [
      ['Tappetini pilates', 'Spesa operativa'],
      ['Spesa privata', 'Spesa personale'],
      ['Acconto INPS', 'Tasse'],
      ['Commissione Carta · pacchetto', 'Spesa operativa'],
    ] as const) {
      const row = within(rowOf(name))
      expect(row.getByRole('img', { name: category }).nextElementSibling).toBe(row.getByText(name))
    }
  })

  it('rows have no inline delete; automatic fee rows have no controls at all', async () => {
    renderExpenses()
    await screen.findByRole('region', { name: 'Una tantum' })
    const fee = rowOf('Commissione Carta · pacchetto')
    expect(within(fee).queryAllByRole('button')).toHaveLength(0)
    expect(
      within(fee).getByText(
        "Commissione automatica: si rimuove modificando o eliminando l'incasso collegato.",
      ),
    ).toBeInTheDocument()
    const manual = rowOf('Tappetini pilates')
    expect(within(manual).queryByRole('button', { name: 'Elimina spesa' })).toBeNull()
  })

  it('tapping a manual row opens its editor', async () => {
    const user = userEvent.setup()
    const { router } = renderExpenses()
    await screen.findByRole('region', { name: 'Una tantum' })
    const expense = mockExpense('Tappetini pilates')
    await user.click(within(rowOf('Tappetini pilates')).getAllByRole('button')[0]!)
    const dialog = await screen.findByRole('dialog', { name: 'Spesa' })
    expect(within(dialog).getByLabelText('Nome della spesa')).toHaveValue('Tappetini pilates')
    expect(router.state.location.search).toBe(`?spesa=${expense.id}`)
  })

  it('delete removes the row and "Annulla" re-creates the same expense', async () => {
    const user = userEvent.setup()
    renderExpenses()
    await screen.findByRole('region', { name: 'Una tantum' })
    const original = mockExpense('Tappetini pilates')
    await user.click(within(rowOf('Tappetini pilates')).getAllByRole('button')[0]!)
    const dialog = await screen.findByRole('dialog', { name: 'Spesa' })
    await user.click(within(dialog).getByRole('button', { name: 'Elimina spesa' }))
    expect(await screen.findByText('Spesa eliminata')).toBeInTheDocument()
    expect(rowNames()).not.toContain('Tappetini pilates')
    expect(getDb().expenses.some((expense) => expense.id === original.id)).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Annulla' }))
    await waitFor(() => {
      expect(getDb().expenses).toHaveLength(15)
    })
    const { id: _oldId, ...draft } = original
    expect(mockExpense('Tappetini pilates')).toMatchObject(draft)
    await waitFor(() => {
      expect(rowNames()).toContain('Tappetini pilates')
    })
    // Let sonner finish unmounting the toast before the environment is torn down.
    await waitFor(() => {
      expect(screen.queryByText('Spesa eliminata')).not.toBeInTheDocument()
    })
  })

  it('shows the empty state without expenses', async () => {
    mutateDb((db) => {
      db.expenses = []
      db.packages = []
    })
    renderExpenses()
    expect(await screen.findByText('Nessuna spesa')).toBeInTheDocument()
    expect(screen.getByText('Aggiungi una spesa con il pulsante in alto.')).toBeInTheDocument()
    const business = screen.getByTestId('expense-totals-business-month')
    expect(business).toHaveTextContent('0,00')
  })
})
