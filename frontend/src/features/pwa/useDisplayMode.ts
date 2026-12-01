import { useMediaQuery } from '@/lib/useMediaQuery'

export const STANDALONE_QUERY = '(display-mode: standalone)'

interface IosNavigator extends Navigator {
  /** Safari only: `true` when launched from the home screen, `false` in a tab. */
  standalone?: boolean
}

/** `true` when running as an installed app (home-screen / standalone window). */
export function isStandalone(): boolean {
  const ios = (navigator as IosNavigator).standalone === true
  const media =
    typeof window.matchMedia === 'function' && window.matchMedia(STANDALONE_QUERY).matches
  return ios || media
}

/** Safari on iOS/iPadOS exposes `navigator.standalone`: installing goes through the Share sheet. */
export function isIosSafari(): boolean {
  return (navigator as IosNavigator).standalone !== undefined
}

export type DisplayMode = 'standalone' | 'browser'

/** Current display mode, re-rendering when the app moves between tab and standalone window. */
export function useDisplayMode(): DisplayMode {
  const media = useMediaQuery(STANDALONE_QUERY)
  return media || (navigator as IosNavigator).standalone === true ? 'standalone' : 'browser'
}
