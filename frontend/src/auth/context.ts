import { createContext } from 'react'
import type { Session } from './session'

export interface AuthContextValue {
  session: Session | null
  /** `true` after an explicit logout (the login page then opens without `?next`). */
  signedOut: boolean
  /** Exchanges credentials for a session; rejects with ApiRequestError/NetworkError. */
  login: (email: string, password: string) => Promise<Session>
  /** Detaches this device's push subscription (best effort), then clears the session. */
  logout: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
