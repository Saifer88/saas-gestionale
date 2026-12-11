import { useSyncExternalStore } from 'react'

const OPEN_DIALOG = '[role="dialog"], [role="alertdialog"]'

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['role'],
  })
  return () => {
    observer.disconnect()
  }
}

/**
 * True while no dialog or sheet is open. Floating, non-modal UI (e.g. the WhatsApp reminder tab)
 * waits for this: an open modal makes the rest of the page inert and would swallow its taps.
 */
export function useNoOpenDialog(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => document.querySelector(OPEN_DIALOG) === null,
    () => true,
  )
}
