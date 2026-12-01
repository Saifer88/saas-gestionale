/** Keep in sync with public/theme-init.js (runs before first paint). */
export const THEME_STORAGE_KEY = 'gestionale.theme'

export const themes = ['system', 'light', 'dark'] as const
export type Theme = (typeof themes)[number]
export type ResolvedTheme = 'light' | 'dark'

export const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: '#fbf9f6',
  dark: '#111111',
}

export const DARK_QUERY = '(prefers-color-scheme: dark)'

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && (themes as readonly string[]).includes(value)
}

export function readStoredTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    return isTheme(saved) ? saved : 'system'
  } catch {
    return 'system'
  }
}

export function systemPrefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches
}

export function resolveTheme(
  theme: Theme,
  prefersDark: boolean = systemPrefersDark(),
): ResolvedTheme {
  if (theme === 'system') return prefersDark ? 'dark' : 'light'
  return theme
}

/** Applies the theme to `<html>` and the theme-color metas (same logic as theme-init.js). */
export function applyTheme(theme: Theme, resolved: ResolvedTheme): void {
  const root = document.documentElement
  root.classList.toggle('dark', resolved === 'dark')
  root.style.colorScheme = resolved
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
  metas.forEach((meta) => {
    if (theme === 'system') {
      const media = meta.getAttribute('media') ?? ''
      meta.content = media.includes('dark') ? THEME_COLORS.dark : THEME_COLORS.light
    } else {
      meta.content = THEME_COLORS[resolved]
    }
  })
}
