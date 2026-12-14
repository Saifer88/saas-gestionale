import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { routes } from '@/app/router'
import { renderRoutes, signIn } from '@/test/utils'

function render(path: string) {
  globalThis.__mediaMatches = () => false
  window.scrollTo = () => undefined
  signIn()
  return renderRoutes(routes, path)
}

describe('Oggi (phones)', () => {
  it('the header bell opens the Oggi page, no sheet or pull tab', async () => {
    const user = userEvent.setup()
    const { router } = render('/clienti')
    const bell = await screen.findByTestId('today-button')
    expect(bell).toHaveAccessibleName('Oggi')
    expect(bell.querySelector('svg.lucide-bell')).not.toBeNull()
    expect(screen.queryByTestId('today-pull-tab')).toBeNull()
    const tabs = within(screen.getByTestId('bottom-tab-bar'))
    expect(tabs.queryByRole('link', { name: 'Oggi' })).toBeNull()
    await user.click(bell)
    await waitFor(() => expect(router.state.location.pathname).toBe('/panoramica/oggi'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Oggi' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('today-button')).toHaveAttribute('aria-current', 'page')
    // Oggi is not a tab: none is active.
    expect(within(screen.getByTestId('bottom-tab-bar')).queryByRole('link', { current: 'page' })).toBeNull()
    // Tapped again, the bell closes Oggi: back to the previous page.
    await user.click(screen.getByTestId('today-button'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/clienti'))
  })

  it('opened from a link, the bell closes Oggi to Panoramica', async () => {
    const user = userEvent.setup()
    const { router } = render('/panoramica/oggi')
    await user.click(await screen.findByTestId('today-button'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/panoramica'))
  })

  it('old links to the sheet (?oggi=1) open the page', async () => {
    const { router } = render('/agenda?oggi=1')
    await waitFor(() => expect(router.state.location.pathname).toBe('/panoramica/oggi'))
  })
})
