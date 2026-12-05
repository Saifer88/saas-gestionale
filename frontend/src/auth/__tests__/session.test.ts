import { listClients } from '@/api/clients'
import { ApiRequestError } from '@/api/http'
import {
  loadSession,
  PASSWORD_CHANGE_EVENT,
  requirePasswordChange,
  sessionAccountId,
  SESSION_STORAGE_KEY,
} from '@/auth/session'
import { seedIds } from '@/mocks/seed'
import { signIn } from '@/test/utils'

describe('session', () => {
  it('reads a session stored before the flag existed as "no change required"', () => {
    const session = signIn()
    const { mustChangePassword: _flag, refreshToken: _token, ...legacy } = session
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(legacy))
    expect(loadSession()).toMatchObject({
      displayName: 'Paola',
      mustChangePassword: false,
      refreshToken: null,
    })
  })

  it('rejects a stored session with an invalid refresh token', () => {
    const session = signIn()
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ ...session, refreshToken: 123 }))
    expect(loadSession()).toBeNull()
  })

  it('retains a remembered session after the access token expires', () => {
    const refreshToken = 'session-id.secret'
    const session = signIn(0, { refreshToken })
    expect(session.expiresAt).toBeLessThanOrEqual(Date.now())
    expect(loadSession()).toMatchObject({ refreshToken })
  })

  it('reads the account id from the token subject', () => {
    const session = signIn(3600, { accountId: seedIds.adminArea.accounts.luca })
    expect(sessionAccountId(session)).toBe(seedIds.adminArea.accounts.luca)
    expect(sessionAccountId({ ...session, accessToken: 'not-a-jwt' })).toBeNull()
  })

  it('flags the stored session and notifies the app, once', () => {
    signIn()
    const seen = vi.fn()
    window.addEventListener(PASSWORD_CHANGE_EVENT, seen)
    requirePasswordChange()
    requirePasswordChange()
    window.removeEventListener(PASSWORD_CHANGE_EVENT, seen)
    expect(loadSession()?.mustChangePassword).toBe(true)
    expect(seen).toHaveBeenCalledTimes(1)
  })

  it('does nothing without a session', () => {
    const seen = vi.fn()
    window.addEventListener(PASSWORD_CHANGE_EVENT, seen)
    requirePasswordChange()
    window.removeEventListener(PASSWORD_CHANGE_EVENT, seen)
    expect(seen).not.toHaveBeenCalled()
  })

  it('a 403 PASSWORD_CHANGE_REQUIRED from any request flags the session (defensive)', async () => {
    // A token still marked as temporary-password reaches an app endpoint: the stored session
    // did not know it yet.
    signIn(3600, { mustChangePassword: true })
    const stored = loadSession()
    if (stored)
      localStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({ ...stored, mustChangePassword: false }),
      )
    expect(loadSession()?.mustChangePassword).toBe(false)
    const error = await listClients('active').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiRequestError)
    expect((error as ApiRequestError).code).toBe('PASSWORD_CHANGE_REQUIRED')
    expect(loadSession()?.mustChangePassword).toBe(true)
  })
})
