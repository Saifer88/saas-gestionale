import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import type { Uuid } from '@/api/types'
import { seedIds } from '@/mocks/seed'
import { renderWithProviders, signIn } from '@/test/utils'
import { ClientCombobox } from '../ClientCombobox'

const { clients } = seedIds

function Harness({
  initial = null,
  exclude,
  includeArchived,
  onPicked,
}: {
  initial?: Uuid | null
  exclude?: Uuid[]
  includeArchived?: Uuid[]
  onPicked?: (id: Uuid) => void
}) {
  const [value, setValue] = useState<Uuid | null>(initial)
  return (
    <ClientCombobox
      value={value}
      exclude={exclude}
      includeArchived={includeArchived}
      onChange={(id) => {
        setValue(id)
        onPicked?.(id)
      }}
    />
  )
}

const optionNames = () =>
  within(screen.getByRole('listbox', { hidden: true }))
    .queryAllByRole('option')
    .map((option) => option.querySelector('span > span')?.textContent)

describe('ClientCombobox', () => {
  beforeEach(() => {
    signIn()
  })

  it('filters without accents and across tokens, hiding archived clients', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Harness />)
    const input = screen.getByRole('combobox', { name: 'Cliente' })
    await user.click(input)
    expect(await screen.findByRole('option', { name: /Martina Rossi/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Davide Costa/ })).not.toBeInTheDocument()

    await user.type(input, 'niccolo')
    expect(optionNames()).toEqual(['Niccolò Zanardelli'])

    await user.clear(input)
    await user.type(input, 'de luca ELENA')
    expect(optionNames()).toEqual(['Elena De Luca'])

    await user.clear(input)
    await user.type(input, 'zzz')
    expect(screen.getByText('Nessun cliente trovato')).toBeInTheDocument()
  })

  it('selects with the keyboard and shows the chip with "Cambia"', async () => {
    const user = userEvent.setup()
    const onPicked = vi.fn()
    renderWithProviders(<Harness onPicked={onPicked} />)
    const input = screen.getByRole('combobox', { name: 'Cliente' })
    await user.click(input)
    await screen.findByRole('option', { name: /Martina Rossi/ })
    // By last name: Bruno, Conti, …; the first option is active, ↓ moves to the second.
    expect(optionNames().slice(0, 2)).toEqual(['Andrea Bruno', 'Matteo Conti'])
    await user.keyboard('{ArrowDown}')
    expect(input).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', { name: /Matteo Conti/ }).id,
    )
    await user.keyboard('{Enter}')
    expect(onPicked).toHaveBeenCalledWith(clients.matteo)

    const chip = screen.getByTestId('client-combobox-selected')
    expect(chip).toHaveTextContent('Matteo Conti')
    await user.click(
      within(chip).getByRole('button', { name: 'Cambia cliente (attuale: Matteo Conti)' }),
    )
    const again = await screen.findByRole('combobox', { name: 'Cliente' })
    await vi.waitFor(() => {
      expect(again).toHaveFocus()
    })
    expect(again).toHaveAttribute('aria-expanded', 'true')
    // Esc closes the search and brings the chip back.
    await user.keyboard('{Escape}')
    expect(screen.getByTestId('client-combobox-selected')).toHaveTextContent('Matteo Conti')
  })

  it('never offers excluded clients; offers the archived ones only when included', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <Harness exclude={[clients.martina]} includeArchived={[clients.davide]} />,
    )
    const input = screen.getByRole('combobox', { name: 'Cliente' })
    await user.click(input)
    await screen.findByRole('option', { name: /Lorenzo Ricci/ })
    expect(screen.queryByRole('option', { name: /Martina Rossi/ })).not.toBeInTheDocument()
    const davide = screen.getByRole('option', { name: /Davide Costa/ })
    expect(davide).toHaveTextContent('Archiviato')
    await user.click(davide)
    expect(screen.getByTestId('client-combobox-selected')).toHaveTextContent('Davide Costa')
  })
})
