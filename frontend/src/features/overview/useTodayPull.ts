import { useRef, type PointerEvent } from 'react'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'

/** `?oggi=1` on any page: the "Oggi" sheet (phones). */
export const TODAY_PARAM = 'oggi'
const PULL_HINT_KEY = 'gestionale.today.pullHintSeen'
/** Downward drag that opens the sheet. */
const PULL_DISTANCE = 36

export function hintSeen() {
  try {
    return localStorage.getItem(PULL_HINT_KEY) === '1'
  } catch {
    return true
  }
}

export function useOpenToday() {
  const sheet = useSearchParamSheet(TODAY_PARAM)
  return () => {
    try {
      localStorage.setItem(PULL_HINT_KEY, '1')
    } catch {
      // Private mode: the hint just shows again next time.
    }
    sheet.open('1')
  }
}

/**
 * Pull-down gesture of the header (phones): a downward drag opens "Oggi", like a notification
 * centre. Only from the top of the page, so it never fights the page scroll.
 */
export function useTodayPull() {
  const open = useOpenToday()
  const start = useRef<{ x: number; y: number } | null>(null)
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      start.current =
        event.pointerType === 'mouse' || window.scrollY > 0
          ? null
          : { x: event.clientX, y: event.clientY }
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const from = start.current
      if (!from) return
      const dy = event.clientY - from.y
      if (dy > PULL_DISTANCE && dy > Math.abs(event.clientX - from.x) * 1.5) {
        start.current = null
        open()
      }
    },
    onPointerUp: () => {
      start.current = null
    },
    onPointerCancel: () => {
      start.current = null
    },
  }
}
