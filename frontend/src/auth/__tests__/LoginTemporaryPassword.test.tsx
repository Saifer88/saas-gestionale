import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LoginPage } from '@/auth/LoginPage'
import { forcedPasswordUrl, safeNext } from '@/auth/next'
import { loadSession } from '@/auth/session'
import { getDb } from '@/mocks/db'
import { seedIds } from '@/mocks/seed'
import { renderRoutes } from '@/test/utils'

const { accounts } = seedIds.adminArea

function renderLogin(path = '/login') {
  return renderRoutes(
    [
      { path: '/login', element: <LoginPage /> },
      { path: '/imposta-password', element: <p>Imposta la tua password</p> },
      { path: '/panoramica', element: <p>Panoramica</p> },
    ],
    path,
  )
}

function temporaryAccount(expiresAt: string) {
  const luca = getDb().accounts.find((account) => account.id === accounts.luca)
  if (!luca) throw new Error('seed')
  luca.password = 'TempPass2345'
  luca.mustChangePassword = true
  luca.temporaryPasswordExpiresAt = expiresAt
}

async function logInAsLuca(password: string) {
  await userEvent.type(screen.getByLabelText('Email'), 'luca@palestra.it')
  await userEvent.type(screen.getByLabelText('Password'), password)
  await userEvent.click(screen.getByRole('button', { name: 'Accedi' }))
}

describe('login with a temporary password', () => {
  it('goes to the forced password screen, carrying the destination', async () => {
    temporaryAccount('2999-01-01T00:00:00')
    const { router } = renderLogin('/login?next=%2Fspese')
    await logInAsLuca('TempPass2345')
    expect(await screen.findByText('Imposta la tua password')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/imposta-password')
    expect(router.state.location.search).toBe('?next=%2Fspese')
    expect(loadSession()).toMatchObject({ mustChangePassword: true, role: 'user' })
  })

  it('goes straight to the app when no change is required', async () => {
    renderLogin()
    await logInAsLuca('qualunque')
    expect(await screen.findByText('Panoramica')).toBeInTheDocument()
    expect(loadSession()).toMatchObject({ mustChangePassword: false, role: 'user' })
  })

  it('explains an expired temporary password (and not "wrong credentials")', async () => {
    temporaryAccount('2000-01-01T00:00:00')
    renderLogin()
    await logInAsLuca('TempPass2345')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "La password temporanea è scaduta. Chiedi all'amministratore di reimpostarla.",
    )
    expect(loadSession()).toBeNull()
  })

  it('refuses a deactivated account with the generic message', async () => {
    const luca = getDb().accounts.find((account) => account.id === accounts.luca)
    if (luca) luca.active = false
    renderLogin()
    await logInAsLuca('qualunque')
    expect(await screen.findByRole('alert')).toHaveTextContent('Email o password non corretti.')
  })
})

describe('next / forced password URLs', () => {
  it('never accepts the forced-password or login routes as a destination', () => {
    expect(safeNext('/imposta-password')).toBe('/panoramica')
    expect(safeNext('/imposta-password?next=%2Fspese')).toBe('/panoramica')
    expect(safeNext('/login')).toBe('/panoramica')
    expect(safeNext('/spese')).toBe('/spese')
  })

  it('builds the forced-password URL, dropping the default destination', () => {
    expect(forcedPasswordUrl('/spese?anno=2025')).toBe(
      `/imposta-password?next=${encodeURIComponent('/spese?anno=2025')}`,
    )
    expect(forcedPasswordUrl('/panoramica')).toBe('/imposta-password')
    expect(forcedPasswordUrl(null)).toBe('/imposta-password')
  })
})
