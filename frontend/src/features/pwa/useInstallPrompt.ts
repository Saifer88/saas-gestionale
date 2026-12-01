import { useCallback, useSyncExternalStore } from 'react'

/** Chromium's `beforeinstallprompt` event (not in lib.dom). */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable'

/**
 * The event can fire before React mounts, so it is captured at module load
 * (`startInstallPromptCapture()` from `main.tsx`) and exposed through a tiny store.
 */
let deferred: BeforeInstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()
let capturing = false

function emit() {
  for (const listener of listeners) listener()
}

export function startInstallPromptCapture(): void {
  if (capturing || typeof window === 'undefined') return
  capturing = true
  window.addEventListener('beforeinstallprompt', (event) => {
    // Keep the browser's mini-infobar away: installing is offered in Settings.
    event.preventDefault()
    deferred = event as BeforeInstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    installed = true
    emit()
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const getAvailable = () => deferred !== null
const getInstalled = () => installed

export function useInstallPrompt() {
  const canPrompt = useSyncExternalStore(subscribe, getAvailable, () => false)
  const justInstalled = useSyncExternalStore(subscribe, getInstalled, () => false)

  const promptInstall = useCallback(async (): Promise<InstallOutcome> => {
    const event = deferred
    if (!event) return 'unavailable'
    await event.prompt()
    const { outcome } = await event.userChoice
    // A prompt can be shown only once per event.
    deferred = null
    emit()
    return outcome
  }, [])

  return { canPrompt, justInstalled, promptInstall }
}
