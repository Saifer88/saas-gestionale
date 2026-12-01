import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { ChoiceChips } from '../ChoiceChips'

function Harness({ initial = null }: { initial?: number | null }) {
  const [value, setValue] = useState<number | null>(initial)
  return (
    <ChoiceChips
      aria-label="Lezioni"
      value={value}
      onChange={setValue}
      options={[
        { value: 5, label: '5' },
        { value: 10, label: '10' },
        { value: 20, label: '20', disabled: true },
      ]}
    />
  )
}

describe('ChoiceChips', () => {
  it('is a group of toggle buttons with a single pressed chip', async () => {
    const user = userEvent.setup()
    render(<Harness initial={10} />)
    const group = screen.getByRole('group', { name: 'Lezioni' })
    expect(group).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '10' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'false')

    await user.click(screen.getByRole('button', { name: '5' }))
    expect(screen.getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '10' })).toHaveAttribute('aria-pressed', 'false')

    // Choosing it again keeps it chosen; disabled chips do nothing.
    await user.click(screen.getByRole('button', { name: '5' }))
    expect(screen.getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: '20' }))
    expect(screen.getByRole('button', { name: '20' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('shows no pressed chip when the value matches none', () => {
    render(<Harness />)
    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveAttribute('aria-pressed', 'false')
    }
  })
})
