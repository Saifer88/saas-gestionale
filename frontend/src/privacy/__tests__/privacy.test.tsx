import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MoneyText } from '@/components/app/MoneyText'
import { PrivacyProvider } from '../PrivacyProvider'
import { PrivacyToggle } from '../PrivacyToggle'
import { PEEK_MS, PRIVACY_STORAGE_KEY } from '../privacy'
import { TooltipProvider } from '@/components/ui/tooltip'
function renderApp(children = <MoneyText cents={125000} />) {
  return render(
    <PrivacyProvider>
      <TooltipProvider>
        <PrivacyToggle />
        {children}
      </TooltipProvider>
    </PrivacyProvider>,
  )
}
describe('privacy mode', () => {
  beforeEach(() => {
    localStorage.clear()
  })
  it('shows amounts by default and toggles with a fixed label + aria-pressed', async () => {
    const user = userEvent.setup()
    const { container } = renderApp()
    const toggle = screen.getByRole('button', { name: 'Nascondi importi' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    expect(container).toHaveTextContent('1.250,00')
    await user.click(toggle)
    expect(screen.getByRole('button', { name: 'Nascondi importi' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(localStorage.getItem(PRIVACY_STORAGE_KEY)).toBe('1')
    expect(container.innerHTML).not.toMatch(/1\.250|125000|250,00/)
    expect(screen.getByRole('button', { name: 'Importo nascosto' })).toBeInTheDocument()
  })
  it('starts hidden when stored and follows the storage event of other tabs', () => {
    localStorage.setItem(PRIVACY_STORAGE_KEY, '1')
    const { container } = renderApp()
    expect(container.innerHTML).not.toMatch(/1\.250/)
    act(() => {
      localStorage.removeItem(PRIVACY_STORAGE_KEY)
      window.dispatchEvent(new StorageEvent('storage', { key: PRIVACY_STORAGE_KEY }))
    })
    expect(container).toHaveTextContent('1.250,00')
  })
  it('peeks at one amount and hides it again after the timeout', () => {
    vi.useFakeTimers()
    try {
      localStorage.setItem(PRIVACY_STORAGE_KEY, '1')
      renderApp(
        <>
          <MoneyText cents={125000} />
          <MoneyText cents={9900} />
        </>,
      )
      const [first] = screen.getAllByRole('button', { name: 'Importo nascosto' })
      act(() => {
        first?.click()
      })
      expect(screen.getByTestId('amount-peek')).toHaveTextContent('1.250,00')
      expect(screen.getAllByTestId('amount-mask')).toHaveLength(1)
      expect(localStorage.getItem(PRIVACY_STORAGE_KEY)).toBe('1')
      act(() => {
        vi.advanceTimersByTime(PEEK_MS + 50)
      })
      expect(screen.queryByTestId('amount-peek')).toBeNull()
      expect(screen.getAllByTestId('amount-mask')).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  })
  it('renders a non-interactive mask when peek is disabled (inside links/buttons)', () => {
    localStorage.setItem(PRIVACY_STORAGE_KEY, '1')
    renderApp(<MoneyText cents={125000} peek={false} />)
    expect(screen.getByRole('img', { name: 'Importo nascosto' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Importo nascosto' })).toBeNull()
  })
})
