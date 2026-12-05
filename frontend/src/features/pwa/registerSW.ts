import { toast } from 'sonner'
import { registerSW } from 'virtual:pwa-register'
import i18n from '@/i18n'

const RETRY_MS = 5 * 1000
const UPDATE_CHECK_MS = 60 * 1000
const RESPONSE_TIMEOUT_MS = 8000
const UPDATE_TOAST_ID = 'pwa-update'

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return

  let updatePending = false
  let checking = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const isSafeToUpdate = () => !document.querySelector('form, [role="dialog"]')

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
    (event: MessageEvent<{ type?: string } | null>) => {
      if (event.data?.type === 'PWA_UPDATE_SAFETY_CHECK') {
        event.ports[0]?.postMessage(isSafeToUpdate())
      } else if (event.data?.type === 'PWA_UPDATE_READY') {
        toast(i18n.t('common:pwa.updateTitle'), {
          id: UPDATE_TOAST_ID,
          description: i18n.t('common:pwa.updateBody'),
          duration: 3000,
        })
      } else if (event.data?.type === 'PWA_UPDATE_CANCELLED') {
        toast.dismiss(UPDATE_TOAST_ID)
      }
    },
  )

  async function tryUpdate() {
    timer = undefined
    if (checking || !updatePending) return
    if (!isSafeToUpdate()) {
      return
    }

    checking = true
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      if (!registration?.waiting) {
        updatePending = false
        return
      }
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

      window.setInterval(() => void checkForRelease(), UPDATE_CHECK_MS)
      document.addEventListener('visibilitychange', () => void checkForRelease())
    },
    onNeedRefresh() {
      updatePending = true
      scheduleUpdate(0)
    },
    onRegisterError(error: unknown) {
      console.warn('Service worker registration failed', error)
    },
  })
}
