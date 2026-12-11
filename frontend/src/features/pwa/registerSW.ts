import { registerSW } from 'virtual:pwa-register'
import { getUpdateStatus, setUpdateStatus } from './updateStatus'

const RETRY_MS = 5 * 1000
const UPDATE_CHECK_MS = 60 * 1000
const RESPONSE_TIMEOUT_MS = 8000

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return

  let updatePending = false
  let checking = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const isSafeToUpdate = () => !document.querySelector('form, [role="dialog"]')
  // A first install (no controlling worker) is silent: only updates of a running app are shown.
  const isUpdate = () => !!navigator.serviceWorker.controller

  const scheduleUpdate = (delay: number) => {
    if (timer !== undefined) clearTimeout(timer)
    timer = setTimeout(() => void tryUpdate(), delay)
  }

  let wasSafe = isSafeToUpdate()
  new MutationObserver(() => {
    const safe = isSafeToUpdate()
    if (safe !== wasSafe) {
      wasSafe = safe
      if (safe && updatePending && !checking) scheduleUpdate(0)
    }
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['role'],
  })

  navigator.serviceWorker.addEventListener(
    'message',
    (event: MessageEvent<{ type?: string; done?: number; total?: number } | null>) => {
      if (event.data?.type === 'PWA_UPDATE_SAFETY_CHECK') {
        event.ports[0]?.postMessage(isSafeToUpdate())
      } else if (event.data?.type === 'PWA_UPDATE_PROGRESS') {
        const { done = 0, total = 0 } = event.data as { done?: number; total?: number }
        if (isUpdate() && !updatePending) setUpdateStatus({ phase: 'downloading', done, total })
      } else if (event.data?.type === 'PWA_UPDATE_READY') {
        setUpdateStatus({ phase: 'applying' })
      } else if (event.data?.type === 'PWA_UPDATE_CANCELLED') {
        setUpdateStatus({ phase: 'waiting' })
      }
    },
  )

  async function tryUpdate() {
    timer = undefined
    if (checking || !updatePending) return
    if (!isSafeToUpdate()) {
      setUpdateStatus({ phase: 'waiting' })
      return
    }

    checking = true
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      if (!registration?.waiting) {
        updatePending = false
        setUpdateStatus({ phase: 'idle' })
        return
      }
      setUpdateStatus({ phase: 'applying' })
      const channel = new MessageChannel()
      const accepted = await new Promise<boolean>((resolve, reject) => {
        const timeout = setTimeout(() => {
          channel.port1.close()
          reject(new Error('Service worker update safety check timed out'))
        }, RESPONSE_TIMEOUT_MS)
        channel.port1.onmessage = (event: MessageEvent<boolean>) => {
          clearTimeout(timeout)
          channel.port1.close()
          resolve(event.data)
        }
        registration.waiting?.postMessage({ type: 'PWA_UPDATE_WHEN_SAFE' }, [channel.port2])
      })
      if (accepted) {
        updatePending = false
      } else {
        // Another tab has an open form or sheet.
        setUpdateStatus({ phase: 'waiting' })
      }
    } catch (error) {
      console.warn('Service worker update failed', error)
    } finally {
      checking = false
      if (updatePending && isSafeToUpdate()) scheduleUpdate(RETRY_MS)
    }
  }

  registerSW({
    immediate: true,
    onRegisteredSW(_url, registration) {
      if (!registration) return
      let checkingForRelease = false
      const checkForRelease = async () => {
        if (document.visibilityState !== 'visible' || checkingForRelease || !navigator.onLine)
          return
        checkingForRelease = true
        try {
          await registration.update()
        } catch (error) {
          console.warn('Service worker update check failed', error)
        } finally {
          checkingForRelease = false
        }
      }

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing
        if (!installing || !isUpdate()) return
        if (getUpdateStatus().phase === 'idle')
          setUpdateStatus({ phase: 'downloading', done: 0, total: 0 })
        installing.addEventListener('statechange', () => {
          if (installing.state === 'redundant' && !updatePending) setUpdateStatus({ phase: 'idle' })
        })
      })

      window.setInterval(() => void checkForRelease(), UPDATE_CHECK_MS)
      document.addEventListener('visibilitychange', () => void checkForRelease())
    },
    onNeedRefresh() {
      updatePending = true
      setUpdateStatus({ phase: isSafeToUpdate() ? 'applying' : 'waiting' })
      scheduleUpdate(0)
    },
    onRegisterError(error: unknown) {
      console.warn('Service worker registration failed', error)
    },
  })
}
