import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PRIVACY_STORAGE_KEY } from '@/privacy/privacy'
import { renderWithProviders } from '@/test/utils'
import { InfoTip } from '../InfoTip'
import { MoneyText } from '../MoneyText'

function Tip() {
  return (
    <InfoTip
      label="Come si calcola: Bianco"
      title="Calcolo del bianco"
      rows={[
        { label: 'Lordo', value: <MoneyText cents={60_000} peek={false} /> },
        { op: '−', label: 'Rivalsa', value: '4%' },
        { op: '=', label: 'Netto', value: <MoneyText cents={44_226} peek={false} /> },
      ]}
    />
  )
}

describe('InfoTip', () => {
  beforeEach(() => {
    localStorage.removeItem(PRIVACY_STORAGE_KEY)
  })

  it('is a button with an accessible name that opens a labelled dialog on click', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Tip />)
    const trigger = screen.getByRole('button', { name: 'Come si calcola: Bianco' })
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog')
    await user.click(trigger)
    const dialog = await screen.findByRole('dialog', { name: 'Calcolo del bianco' })
    // Real table: operator words for screen readers, amounts and formula text.
    expect(within(dialog).getByRole('table')).toBeInTheDocument()
    expect(
      within(dialog)
        .getAllByRole('rowheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Lordo', 'Rivalsa', 'Netto'])
    expect(within(dialog).getByText('meno')).toHaveClass('sr-only')
    expect(dialog).toHaveTextContent('600,00')
    expect(dialog).toHaveTextContent('442,26')
  })

  it('opens with Enter, closes with Escape and keeps the focus on the trigger', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Tip />)
    await user.tab()
    const trigger = screen.getByRole('button', { name: 'Come si calcola: Bianco' })
    await waitFor(() => {
      expect(trigger).toHaveFocus()
    })
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(trigger).toHaveFocus()
  })

  it('a second tap closes it, an outside tap too', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <>
        <Tip />
        <button type="button">fuori</button>
      </>,
    )
    const trigger = screen.getByRole('button', { name: 'Come si calcola: Bianco' })
    await user.click(trigger)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await user.click(trigger)
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    await user.click(trigger)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'fuori' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('opens on mouse hover and a click then keeps it open', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Tip />)
    const trigger = screen.getByRole('button', { name: 'Come si calcola: Bianco' })
    await user.hover(trigger)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    await user.click(trigger)
    await user.unhover(trigger)
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('masks the amounts while privacy mode is on', async () => {
    const user = userEvent.setup()
    localStorage.setItem(PRIVACY_STORAGE_KEY, '1')
    renderWithProviders(<Tip />)
    await user.click(screen.getByRole('button', { name: 'Come si calcola: Bianco' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog.textContent).not.toMatch(/\d,\d{2}/)
    expect(within(dialog).getAllByTestId('amount-mask')).toHaveLength(2)
    // Percentages are not private.
    expect(dialog).toHaveTextContent('4%')
  })

  it('a figure can be the trigger: its name adds the explanation', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <InfoTip label="Dettaglio" title="Passaggi" rows={[{ label: 'Lordo', value: '1' }]}>
        <MoneyText cents={1000} peek={false} />
      </InfoTip>,
    )
    const trigger = screen.getByRole('button', { name: /10,00.*Dettaglio/ })
    await user.click(trigger)
    expect(await screen.findByRole('dialog', { name: 'Passaggi' })).toBeInTheDocument()
  })
})
