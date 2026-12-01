import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { renderWithProviders } from '@/test/utils'
import { ResponsiveSheet } from '../ResponsiveSheet'

function Harness({ dirty, onClosed }: { dirty: boolean; onClosed: () => void }) {
  const [open, setOpen] = useState(true)
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) onClosed()
      }}
      title="Nuovo cliente"
      dirty={dirty}
    >
      <p>Contenuto</p>
    </ResponsiveSheet>
  )
}

describe.each([
  ['mobile drawer', false],
  ['desktop dialog', true],
])('ResponsiveSheet (%s)', (_, desktop) => {
  beforeEach(() => {
    globalThis.__mediaMatches = (query) => desktop && query.includes('min-width: 1024px')
  })

  it('closes immediately when there are no changes', async () => {
    const onClosed = vi.fn()
    renderWithProviders(<Harness dirty={false} onClosed={onClosed} />)
    expect(await screen.findByText('Contenuto')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Annulla' }))

    expect(onClosed).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Annullare le modifiche?')).not.toBeInTheDocument()
  })

  it('asks for confirmation when dirty and closes only after discarding', async () => {
    const onClosed = vi.fn()
    renderWithProviders(<Harness dirty onClosed={onClosed} />)
    await screen.findByText('Contenuto')

    await userEvent.click(screen.getByRole('button', { name: 'Annulla' }))

    const confirm = await screen.findByRole('alertdialog', { name: 'Annullare le modifiche?' })
    expect(confirm).toBeInTheDocument()
    expect(onClosed).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Continua a modificare' }))
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })
    expect(onClosed).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Annulla' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Annulla modifiche' }))
    expect(onClosed).toHaveBeenCalledTimes(1)
  })
})
