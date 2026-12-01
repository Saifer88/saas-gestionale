import { useCallback, useEffect, useState } from 'react'
import { isStandalone } from '@/features/pwa/useDisplayMode'
import { getDeviceSubscription, subscribeDevice, unsubscribeDevice } from './push'

/**
 * Device push state machine:
 * - `unsupported`: no service worker / Push API, even as an installed app;
 * - `needs-install`: no Push API in a browser tab (iOS Safari): install to the home screen first;
 * - `default`: possible, not subscribed (permission not asked yet, dismissed, or granted but off);
 * - `denied`: the user blocked notifications (only the browser/system settings can undo it);
 * - `subscribed`: permission granted and an active subscription on this device;
 * - `error`: the last subscribe/unsubscribe failed (tap again to retry).
 */
export type PushState =
  'unsupported' | 'needs-install' | 'default' | 'denied' | 'subscribed' | 'error'

/** Synchronous part of the detection (everything but the existing subscription). */
export function detectPushState(): Exclude<PushState, 'subscribed' | 'error'> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return 'unsupported'
  if (!('PushManager' in window) || !('Notification' in window)) {
    return isStandalone() ? 'unsupported' : 'needs-install'
  }
  if (Notification.permission === 'denied') return 'denied'
  return 'default'
}

async function resolvePushState(): Promise<PushState> {
  const base = detectPushState()
  if (base !== 'default' || Notification.permission !== 'granted') return base
  const subscription = await getDeviceSubscription()
  return subscription ? 'subscribed' : 'default'
}

export type PushAction = 'subscribed' | 'default' | 'denied' | 'error'

export function usePushState() {
  const [state, setState] = useState<PushState>(detectPushState)
  const [checking, setChecking] = useState(() => detectPushState() === 'default')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const refresh = () => {
      resolvePushState()
        .catch(() => detectPushState())
        .then((next) => {
          if (!active) return
          setState(next)
          setChecking(false)
        })
        .catch(() => undefined)
    }
    refresh()
    // Permission may change in the browser/system settings while the app is in background.
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  /** Must run from a user gesture: it may show the permission prompt. */
  const enable = useCallback(async (): Promise<PushAction> => {
    setBusy(true)
    try {
      let permission = Notification.permission
      if (permission === 'default') permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        const next = permission === 'denied' ? 'denied' : 'default'
        setState(next)
        return next
      }
      await subscribeDevice()
      setState('subscribed')
      return 'subscribed'
    } catch {
      setState('error')
      return 'error'
    } finally {
      setBusy(false)
    }
  }, [])

  const disable = useCallback(async (): Promise<PushAction> => {
    setBusy(true)
    try {
      await unsubscribeDevice()
      setState('default')
      return 'default'
    } catch {
      // The local subscription may be gone even if the backend call failed.
      const next = await resolvePushState().catch(() => 'error' as const)
      setState(next === 'subscribed' ? 'error' : next)
      return 'error'
    } finally {
      setBusy(false)
    }
  }, [])

  return { state, checking, busy, enable, disable }
}
