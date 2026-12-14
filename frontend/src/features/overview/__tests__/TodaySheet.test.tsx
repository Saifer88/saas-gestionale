import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { routes } from '@/app/router'
import { useNow } from '@/features/agenda/useNow'
import { renderRoutes, signIn } from '@/test/utils'

vi.mock('@/features/agenda/useNow', () => ({
  useNow: vi.fn(() => new Date(new Date().setHours(19, 0, 0, 0))),
}))

describe('Oggi sheet (phones)', () => {
  it('replaces the "Oggi" tab with Clienti and opens from the header icon', async () => {
    vi.mocked(useNow).mockReturnValue(new Date(new Date().setHours(19, 0, 0, 0)))
    const user = userEvent.setup()
    signIn()
    window.scrollTo = () => undefined
    const { router } = renderRoutes(routes, '/agenda')
    const tabs = within(await screen.findByTestId('bottom-tab-bar'))
    expect(tabs.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Panoramica',
      'Clienti',
      'Agenda',
      'Pacchetti',
      'Spese',
    ])
    const button = await screen.findByRole('button', { name: 'Oggi' })
    // A bell, right of the privacy eye and left of the menu.
    expect(button.querySelector('svg.lucide-bell')).not.toBeNull()
    expect(
      button
        .parentElement!.querySelector('[data-testid="privacy-toggle"]')!
        .compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      button.compareDocumentPosition(
        button.parentElement!.querySelector('[data-testid="more-nav-button"]')!,
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    await waitFor(() =>
      expect(button.getAttribute('aria-description')).toMatch(/^\d+ lezion[ei] da sistemare$/),
    )
    await user.click(button)
    expect(router.state.location.search).toContain('oggi=1')
    const sheet = await screen.findByRole('dialog', { name: 'Oggi' })
    expect(await within(sheet).findByRole('region', { name: 'Da sistemare' })).toBeVisible()
    expect(within(sheet).getByTestId('today-summary')).toBeInTheDocument()
    // The rest of the day lives in the Agenda day view.
    expect(within(sheet).queryByRole('region', { name: 'Resto della giornata' })).toBeNull()
    expect(within(sheet).getByRole('link', { name: 'Apri Agenda' })).toBeVisible()
    // A notification centre: it comes down from the top.
    expect(sheet).toHaveAttribute('data-vaul-drawer-direction', 'top')
  })

  it('opens from the pull tab, which then goes away, and by pulling the header down', async () => {
    localStorage.clear()
    const user = userEvent.setup()
    signIn()
    window.scrollTo = () => undefined
    const { router } = renderRoutes(routes, '/clienti')
    const tab = await screen.findByRole('button', { name: /^Apri Oggi/ })
    expect(tab).toHaveClass('today-pull-tab-bounce')
    await user.click(tab)
    await waitFor(() => expect(router.state.location.search).toContain('oggi=1'))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(router.state.location.search).not.toContain('oggi=1'))
    // A one-time hint: gone once "Oggi" has been opened.
    expect(screen.queryByTestId('today-pull-tab')).toBeNull()

    // jsdom has no PointerEvent: mouse events carrying the touch pointer fields.
    const header = screen.getAllByTestId('page-header')[0]!
    const pointer = (type: string, clientY: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientX: 200, clientY })
      Object.assign(event, { pointerType: 'touch', pointerId: 1 })
      fireEvent(header, event)
    }
    pointer('pointerdown', 20)
    pointer('pointermove', 40)
    expect(router.state.location.search).not.toContain('oggi=1')
    pointer('pointermove', 80)
    await waitFor(() => expect(router.state.location.search).toContain('oggi=1'))
  })
})
