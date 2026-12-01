import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { login as loginRequest } from '@/api/auth'
import type { TokenResponse } from '@/api/types'
import { detachDeviceOnLogout, rebindDeviceAfterLogin } from '@/features/notifications/push'
import { AuthContext, type AuthContextValue } from './context'
import {
  clearSession,
  expireSession,
  loadSession,
  PASSWORD_CHANGE_EVENT,
  saveSession,
  SESSION_EXPIRED_EVENT,
  SESSION_STORAGE_KEY,
  sessionFromToken,
  type Session,
} from './session'

/** setTimeout cannot wait longer than ~24.8 days. */
const MAX_TIMEOUT = 2 ** 31 - 1

export function AuthProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(() => loadSession())
  const [signedOut, setSignedOut] = useState(false)

  // Auto-logout when the token expires (also covers an app resumed after a long sleep).
  useEffect(() => {
    if (!session) return
    const check = () => {
      if (session.expiresAt <= Date.now()) expireSession()
    }
    const timer = window.setTimeout(
      check,
      Math.min(Math.max(session.expiresAt - Date.now(), 0), MAX_TIMEOUT),
    )
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [session])

  // Expired token or 401 from any request.
  useEffect(() => {
    const onExpired = () => {
      setSession(null)
      queryClient.clear()
      toast.error(t('errors.sessionExpired'), {
        id: 'session-expired',
        description: t('errors.sessionExpiredBody'),
      })
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
    }
  }, [queryClient, t])

  // 403 PASSWORD_CHANGE_REQUIRED from any request: the stored session is now flagged.
  useEffect(() => {
    const onRequired = () => {
      setSession(loadSession())
    }
    window.addEventListener(PASSWORD_CHANGE_EVENT, onRequired)
    return () => {
      window.removeEventListener(PASSWORD_CHANGE_EVENT, onRequired)
    }
  }, [])
  // Login/logout in another tab of the app.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === SESSION_STORAGE_KEY || event.key === null) setSession(loadSession())
    }
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const response = await loginRequest({ email: email.trim(), password })
    const next = sessionFromToken(response)
    saveSession(next)
    setSignedOut(false)
    setSession(next)
    void rebindDeviceAfterLogin()
    return next
  }, [])

  const replaceSession = useCallback((token: TokenResponse) => {
    const next = sessionFromToken(token)
    saveSession(next)
    setSession(next)
    return next
  }, [])
  const logout = useCallback(async () => {
    // Before clearSession: the backend DELETE still needs this session's token.
    await detachDeviceOnLogout()
    clearSession()
    setSignedOut(true)
    setSession(null)
    queryClient.clear()
  }, [queryClient])

  const value = useMemo<AuthContextValue>(
    () => ({ session, signedOut, login, replaceSession, logout }),
    [session, signedOut, login, replaceSession, logout],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
