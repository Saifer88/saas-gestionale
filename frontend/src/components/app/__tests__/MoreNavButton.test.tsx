import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { renderWithProviders, signIn } from '@/test/utils'
import { PageHeader } from '../PageHeader'

describe('mobile navigation', () => {
  it('is available on detail pages and marks the owning section current', async () => {
    signIn()
    const user = userEvent.setup()
    renderWithProviders(
      <MemoryRouter initialEntries={['/clienti/example']}>
        <PageHeader title="Cliente" leading={<button>Indietro</button>} />
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('button', { name: 'Menu' }))
    const menu = await screen.findByRole('dialog', { name: 'Menu' })
    expect(within(menu).getByRole('link', { name: 'Clienti' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(menu).getByRole('link', { name: 'Utenti e studi' })).toBeVisible()
    await user.click(within(menu).getByRole('link', { name: 'Agenda' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument(),
    )
    await user.click(screen.getByRole('button', { name: 'Menu' }))
    expect(await screen.findByRole('link', { name: 'Agenda' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('hides admin navigation from operators and closes with Escape', async () => {
    signIn(3600, { role: 'user' })
    const user = userEvent.setup()
    renderWithProviders(
      <MemoryRouter>
        <PageHeader title="Panoramica" />
      </MemoryRouter>,
    )
    const trigger = screen.getByRole('button', { name: 'Menu' })
    await user.click(trigger)
    const menu = await screen.findByRole('dialog', { name: 'Menu' })
    expect(within(menu).queryByRole('link', { name: 'Utenti e studi' })).not.toBeInTheDocument()
    expect(within(menu).getByRole('link', { name: 'Servizi' })).toBeVisible()
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument(),
    )
  })
})
