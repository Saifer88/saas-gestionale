import { useCallback, useSyncExternalStore } from 'react'

/** Tailwind `lg` breakpoint: dedicated desktop layout from here up. */
export const DESKTOP_QUERY = '(min-width: 1024px)'

function getMatch(query: string): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(query).matches
    : false
}

/** Subscribes to a CSS media query. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== 'function') return () => undefined
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => {
        list.removeEventListener('change', onChange)
      }
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => getMatch(query),
    () => false,
  )
}

/** `true` at ≥ 1024px. */
export function useIsDesktop(): boolean {
  return useMediaQuery(DESKTOP_QUERY)
}
