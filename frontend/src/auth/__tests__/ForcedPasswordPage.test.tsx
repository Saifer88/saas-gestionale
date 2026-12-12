import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ForcedPasswordPage } from '@/auth/ForcedPasswordPage'
import { FORCED_PASSWORD_PATH } from '@/auth/next'
import { RequireAuth } from '@/auth/RequireAuth'
import { loadSession } from '@/auth/session'
import { getDb } from '@/mocks/db'
import { seedIds } from '@/mocks/seed'
import { renderRoutes, signIn } from '@/test/utils'

const { accounts, studios } = seedIds.adminArea
const TEMPORARY = 'TempPass2345'

const routes = [
  { path: '/login', element: <p>Pagina di accesso</p> },
  {
    element: <RequireAuth />,
    children: [
      { path: FORCED_PASSWORD_PATH, element: <ForcedPasswordPage /> },
      { path: '/panoramica', element: <p>Panoramica</p> },
      { path: '/spese', element: <p>Elenco spese</p> },
    ],
  },
]

/** A user who has just logged in with a temporary password. */
function signInWithTemporaryPassword() {
  const luca = getDb().accounts.find((account) => account.id === accounts.luca)
  if (!luca) throw new Error('seed')
  luca.password = TEMPORARY
  luca.mustChangePassword = true
  luca.temporaryPasswordExpiresAt = '2999-01-01T00:00:00'
  return signIn(3600, {
    accountId: accounts.luca,
    studioId: studios.palestra,
    role: 'user',
    displayName: 'Luca Ferri',
    mustChangePassword: true,
  })
}

describe('forced password change', () => {
  beforeEach(() => {
    window.scrollTo = () => undefined
  })

  it('redirects every other route to "Imposta la tua password", keeping the destination', async () => {
    signInWithTemporaryPassword()
    const { router } = renderRoutes(routes, '/spese')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Imposta la tua password' }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(FORCED_PASSWORD_PATH)
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent('/spese')}`)
    expect(screen.queryByText('Elenco spese')).not.toBeInTheDocument()
    // Password managers save the new password under the signed-in account.
    expect(document.querySelector('input[autocomplete="username"]')).toHaveValue(
      'paola@studio.it',
    )
  })

  it('validates, then replaces the temporary password and continues to the destination', async () => {
    const user = userEvent.setup()
    signInWithTemporaryPassword()
    renderRoutes(routes, '/spese')
    await screen.findByRole('heading', { name: 'Imposta la tua password' })
    await user.click(screen.getByRole('button', { name: 'Imposta password' }))
    expect(await screen.findByText('Inserisci la password attuale.')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Password temporanea'), TEMPORARY)
    await user.type(screen.getByLabelText('Nuova password', { exact: true }), 'corta')
    await user.click(screen.getByRole('button', { name: 'Imposta password' }))
    expect(
      await screen.findByText('La nuova password deve avere almeno 8 caratteri'),
    ).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Nuova password', { exact: true }))
    await user.type(screen.getByLabelText('Nuova password', { exact: true }), TEMPORARY)
    await user.type(screen.getByLabelText('Conferma nuova password'), TEMPORARY)
    await user.click(screen.getByRole('button', { name: 'Imposta password' }))
    expect(
      await screen.findByText('La nuova password deve essere diversa da quella attuale.'),
    ).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Nuova password', { exact: true }))
    await user.clear(screen.getByLabelText('Conferma nuova password'))
    await user.type(screen.getByLabelText('Nuova password', { exact: true }), 'la-mia-password')
    await user.type(screen.getByLabelText('Conferma nuova password'), 'la-mia-password')
    await user.click(screen.getByRole('button', { name: 'Imposta password' }))

    expect(await screen.findByText('Elenco spese')).toBeInTheDocument()
    // The stored session now carries the fresh token, no longer flagged.
    expect(loadSession()).toMatchObject({ mustChangePassword: false, displayName: 'Luca Ferri' })
    const luca = getDb().accounts.find((account) => account.id === accounts.luca)
    expect(luca).toMatchObject({ password: 'la-mia-password', mustChangePassword: false })
  })

  it('shows the error of a wrong temporary password and stays on the screen', async () => {
    const user = userEvent.setup()
    signInWithTemporaryPassword()
    renderRoutes(routes, '/panoramica')
    await screen.findByRole('heading', { name: 'Imposta la tua password' })
    await user.type(screen.getByLabelText('Password temporanea'), 'sbagliata')
    await user.type(screen.getByLabelText('Nuova password', { exact: true }), 'la-mia-password')
    await user.type(screen.getByLabelText('Conferma nuova password'), 'la-mia-password')
    await user.click(screen.getByRole('button', { name: 'Imposta password' }))
    expect(await screen.findByText('La password attuale non è corretta.')).toBeInTheDocument()
    expect(loadSession()?.mustChangePassword).toBe(true)
  })

  it('lets the user leave: Esci ends the session', async () => {
    const user = userEvent.setup()
    signInWithTemporaryPassword()
    renderRoutes(routes, '/panoramica')
    await screen.findByRole('heading', { name: 'Imposta la tua password' })
    await user.click(screen.getByRole('button', { name: 'Esci' }))
    expect(await screen.findByText('Pagina di accesso')).toBeInTheDocument()
    await waitFor(() => {
      expect(loadSession()).toBeNull()
    })
  })

  it('does nothing for an account that does not need it (back button, bookmark)', async () => {
    signIn()
    renderRoutes(routes, FORCED_PASSWORD_PATH)
    expect(await screen.findByText('Panoramica')).toBeInTheDocument()
  })
})
