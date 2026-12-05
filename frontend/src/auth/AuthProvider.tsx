import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { login as loginRequest, revokeSession } from '@/api/auth'
import { ApiRequestError, NetworkError } from '@/api/http'
import { createQueryClient } from '@/api/queryClient'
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
  SESSION_UPDATED_EVENT,
  SESSION_STORAGE_KEY,
  sessionAccountId,
  sessionFromToken,
  type Session,
} from './session'

/** setTimeout cannot wait longer than ~24.8 days. */
const MAX_TIMEOUT = 2 ** 31 - 1

interface QueryScopeProps {
  children: ReactNode
  createClient?: () => QueryClient
}

function QueryScope({ children, createClient = createQueryClient }: QueryScopeProps) {
  const [client] = useState(createClient)
  useEffect(() => () => client.clear(), [client])
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

export function AuthProvider({ children, createClient }: QueryScopeProps) {
  const { t } = useTranslation()
  const [session, setSession] = useState<Session | null>(() => loadSession())
  const [signedOut, setSignedOut] = useState(false)

  // Ordinary sessions end when their access token expires. Remembered sessions refresh on demand.
  useEffect(() => {
    if (!session || session.refreshToken) return
    const expiresAt = session.expiresAt
    const check = () => {
      if (expiresAt <= Date.now()) expireSession()
    }
    const timer = window.setTimeout(
      check,
      Math.min(Math.max(expiresAt - Date.now(), 0), MAX_TIMEOUT),
    )
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [session])

  useEffect(() => {
    const onUpdated = () => setSession(loadSession())
    window.addEventListener(SESSION_UPDATED_EVENT, onUpdated)
    return () => window.removeEventListener(SESSION_UPDATED_EVENT, onUpdated)
  }, [])

  // Expired token or 401 from any request.
  useEffect(() => {
    const onExpired = () => {
      setSession(null)
      toast.error(t('errors.sessionExpired'), {
        id: 'session-expired',
        description: t('errors.sessionExpiredBody'),
      })
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
    }
  }, [t])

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
      if (event.key === SESSION_STORAGE_KEY || event.key === null) {
        const next = loadSession()
        if (next) setSignedOut(false)
        setSession(next)
      }
    }
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const login = useCallback(async (email: string, password: string, rememberMe: boolean) => {
    const response = await loginRequest({ email: email.trim(), password, rememberMe })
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
    const current = loadSession()
    try {
      if (current?.refreshToken) await revokeSession(current.refreshToken)
    } catch (error) {
      if (!(error instanceof ApiRequestError || error instanceof NetworkError)) throw error
      toast.error(t('errors.logoutFailed'))
    } finally {
      clearSession()
      setSignedOut(true)
      setSession(null)
    }
  }, [t])

  const value = useMemo<AuthContextValue>(
    () => ({ session, signedOut, login, replaceSession, logout }),
    [session, signedOut, login, replaceSession, logout],
  )

  // Remount observers and drafts too; late mutation callbacks retain only the old client.
  const scope = session
    ? JSON.stringify([
        session.studioId,
        session.role,
        sessionAccountId(session) ?? session.accessToken,
      ])
    : 'anonymous'
  return (
    <AuthContext value={value}>
      <QueryScope key={scope} createClient={createClient}>
        {children}
      </QueryScope>
    </AuthContext>
  )
}
