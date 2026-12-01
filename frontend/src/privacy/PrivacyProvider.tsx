import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { PrivacyContext, type PrivacyContextValue } from './context'
import { PRIVACY_STORAGE_KEY, readStoredHidden, storeHidden } from './privacy'
/**
 * Hide/show amounts, persisted in localStorage `gestionale.hideAmounts`. The initial state is read
 * synchronously (the app renders client-side only), so amounts never flash before the preference
 * applies. Other tabs follow through the `storage` event. Logout does not clear it.
 */
export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [hidden, setHiddenState] = useState<boolean>(readStoredHidden)
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      // `key === null`: storage cleared.
      if (event.key === PRIVACY_STORAGE_KEY || event.key === null)
        setHiddenState(readStoredHidden())
    }
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  const setHidden = useCallback((next: boolean) => {
    storeHidden(next)
    setHiddenState(next)
  }, [])
  const toggle = useCallback(() => {
    setHidden(!hidden)
  }, [hidden, setHidden])
  const value = useMemo<PrivacyContextValue>(
    () => ({ hidden, setHidden, toggle }),
    [hidden, setHidden, toggle],
  )
  return <PrivacyContext value={value}>{children}</PrivacyContext>
}
