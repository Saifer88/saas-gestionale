import { toast } from 'sonner'
import { registerSW } from 'virtual:pwa-register'
import i18n from '@/i18n'

const UPDATE_TOAST_ID = 'pwa-update'

/**
 * Registers the PWA service worker (`registerType: 'prompt'`): a new version waits until the
 * user taps «Aggiorna» in the toast, then the page reloads on the new shell.
 */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      toast(i18n.t('common:pwa.updateTitle'), {
        id: UPDATE_TOAST_ID,
        description: i18n.t('common:pwa.updateBody'),
        duration: Infinity,
        action: {
          label: i18n.t('common:pwa.update'),
          onClick: () => void updateSW(true),
        },
      })
    },
    onRegisterError(error: unknown) {
      console.warn('Service worker registration failed', error)
    },
  })
}
