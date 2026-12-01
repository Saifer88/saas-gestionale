import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ThemeProvider } from '@/theme/ThemeProvider'
import { THEME_STORAGE_KEY } from '@/theme/theme'
import { useTheme } from '@/theme/useTheme'

function Probe() {
  const { theme, resolvedTheme, setTheme } = useTheme()
  return (
    <div>
      <p>
        {theme}/{resolvedTheme}
      </p>
      <button type="button" onClick={() => setTheme('dark')}>
        dark
      </button>
      <button type="button" onClick={() => setTheme('light')}>
        light
      </button>
      <button type="button" onClick={() => setTheme('system')}>
        system
      </button>
    </div>
  )
}

function addThemeMetas() {
  document.head.innerHTML = `
    <meta name="theme-color" content="#fbf9f6" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#111111" media="(prefers-color-scheme: dark)" />`
}

const metaContents = () =>
  Array.from(document.querySelectorAll('meta[name="theme-color"]')).map((m) =>
    m.getAttribute('content'),
  )

describe('ThemeProvider', () => {
  beforeEach(() => {
    addThemeMetas()
    document.documentElement.className = ''
  })

  it('defaults to system and follows the OS preference', () => {
    globalThis.__mediaMatches = (query) => query === '(prefers-color-scheme: dark)'
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(screen.getByText('system/dark')).toBeInTheDocument()
    expect(document.documentElement).toHaveClass('dark')
    expect(metaContents()).toEqual(['#fbf9f6', '#111111'])
  })

  it('applies and persists an explicit choice, including theme-color', async () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'dark' }))
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(document.documentElement).toHaveClass('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
    expect(metaContents()).toEqual(['#111111', '#111111'])

    await userEvent.click(screen.getByRole('button', { name: 'light' }))
    expect(document.documentElement).not.toHaveClass('dark')
    expect(metaContents()).toEqual(['#fbf9f6', '#fbf9f6'])

    await userEvent.click(screen.getByRole('button', { name: 'system' }))
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system')
    expect(metaContents()).toEqual(['#fbf9f6', '#111111'])
  })

  it('restores the saved theme on start', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(screen.getByText('dark/dark')).toBeInTheDocument()
  })

  it('ignores invalid stored values and syncs changes from other tabs', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'purple')
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(screen.getByText('system/light')).toBeInTheDocument()

    act(() => {
      localStorage.setItem(THEME_STORAGE_KEY, 'dark')
      window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY }))
    })
    expect(screen.getByText('dark/dark')).toBeInTheDocument()
  })
})
