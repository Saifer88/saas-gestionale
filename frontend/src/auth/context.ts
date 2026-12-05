import { createContext } from 'react'
import type { TokenResponse } from '@/api/types'
import type { Session } from './session'

export interface AuthContextValue {
  session: Session | null
  /** `true` after an explicit logout (the login page then opens without `?next`). */
  signedOut: boolean
  /** Exchanges credentials for a session; rejects with ApiRequestError/NetworkError. */
  login: (email: string, password: string, rememberMe: boolean) => Promise<Session>
  /** Stores the session of a fresh token (after change-password: the old token is revoked). */
  replaceSession: (token: TokenResponse) => Session
  /** Detaches this device's push subscription (best effort), then clears the session. */
  logout: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
