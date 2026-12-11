import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import type { SessionStatus, Uuid } from '@/api/types'
import { getDb, type MockSession } from '@/mocks/db'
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
    getDb().sessions = []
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
    await waitFor(() => {
      expect(again).toHaveFocus()
    })
    expect(again).toHaveAttribute('aria-expanded', 'true')
    // Esc closes the search and brings the chip back.
    await user.keyboard('{Escape}')
    expect(screen.getByTestId('client-combobox-selected')).toHaveTextContent('Matteo Conti')
  })

  it('ranks started lessons, breaks ties by name and refreshes the cutoff when reopened', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2025-01-08T09:00:00Z')) // 10:00 in the demo studio
      signIn()
      const db = getDb()
      const participant = db.participants[0]!
      db.sessions = []
      db.participants = []
      const lesson = (
        time: string,
        durationMinutes: number,
        status: SessionStatus,
        ...ids: Uuid[]
      ) => {
        const session: MockSession = {
          id: crypto.randomUUID(),
          startDate: `2025-01-08T${time}:00`,
          durationMinutes,
          serviceId: null,
          courseId: null,
          notes: '',
          invoiceDate: null,
          status,
        }
        db.sessions.push(session)
        ids.forEach((clientId) =>
          db.participants.push({ ...participant, sessionId: session.id, clientId }),
        )
      }
      lesson('08:00', 115, 'COMPLETED', clients.lorenzo, clients.martina)
      lesson('09:20', 15, 'COMPLETED', clients.sofia)
      lesson('07:30', 160, 'PLANNED', clients.niccolo)
      lesson('10:01', 45, 'PLANNED', clients.matteo)
      lesson('09:58', 45, 'NO_SHOW', clients.andrea)
      lesson('09:59', 45, 'CANCELLED', clients.lorenzo)

      const user = userEvent.setup()
      renderWithProviders(<Harness />)
      const input = screen.getByRole('combobox')
      await user.click(input)
      await screen.findByRole('option', { name: /Martina Rossi/ })
      expect(optionNames().slice(0, 6)).toEqual([
        'Niccolò Zanardelli',
        'Lorenzo Ricci',
        'Martina Rossi',
        'Sofia Gallo',
        'Andrea Bruno',
        'Matteo Conti',
      ])
      await user.keyboard('{Escape}')
      vi.setSystemTime(new Date('2025-01-08T09:01:00Z'))
      await user.click(input)
      await screen.findByRole('option', { name: /Matteo Conti/ })
      expect(optionNames().slice(0, 2)).toEqual(['Matteo Conti', 'Niccolò Zanardelli'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('never offers excluded clients; offers the archived ones only when included', async () => {
    const user = userEvent.setup()
    renderWithProviders(<Harness exclude={[clients.martina]} includeArchived={[clients.davide]} />)
    const input = screen.getByRole('combobox', { name: 'Cliente' })
    await user.click(input)
    await screen.findByRole('option', { name: /Lorenzo Ricci/ })
    expect(screen.queryByRole('option', { name: /Martina Rossi/ })).not.toBeInTheDocument()
    const davide = screen.getByRole('option', { name: /Davide Costa/ })
    expect(davide).toHaveTextContent('Archiviato')
    await user.click(davide)
    expect(screen.getByTestId('client-combobox-selected')).toHaveTextContent('Davide Costa')
  })

  describe('on a touch phone', () => {
    beforeEach(() => {
      globalThis.__mediaMatches = (query) => query.includes('pointer: coarse')
    })
    afterEach(() => {
      globalThis.__mediaMatches = undefined
    })

    it('opens a full-screen list without focusing the search, then picks a client', async () => {
      const user = userEvent.setup()
      const picked = vi.fn()
      renderWithProviders(<Harness onPicked={picked} />)
      await user.click(screen.getByRole('button', { name: 'Cliente' }))
      const dialog = within(await screen.findByRole('dialog', { name: 'Cliente' }))
      const search = dialog.getByRole('searchbox', { name: 'Cerca per nome, email o telefono' })
      expect(search).not.toHaveFocus()
      expect(await dialog.findByRole('button', { name: /Martina Rossi/ })).toBeVisible()

      await user.type(search, 'de luca')
      await user.click(dialog.getByRole('button', { name: /Elena De Luca/ }))
      expect(picked).toHaveBeenCalledWith(clients.elena)
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(screen.getByTestId('client-combobox-selected')).toHaveTextContent('Elena De Luca')
    })
  })
})
