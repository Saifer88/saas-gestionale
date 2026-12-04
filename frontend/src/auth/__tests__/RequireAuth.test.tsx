import { useQuery } from '@tanstack/react-query'
import { act, screen } from '@testing-library/react'
import { RequireAuth } from '@/auth/RequireAuth'
import { expireSession, loadSession, saveSession, SESSION_STORAGE_KEY } from '@/auth/session'
import { renderRoutes, signIn } from '@/test/utils'

const routes = [
  { path: '/login', element: <p>Pagina di accesso</p> },
  {
    element: <RequireAuth />,
    children: [{ path: '/spese', element: <p>Contenuto protetto</p> }],
  },
]

describe('RequireAuth', () => {
  it('discards the first studio’s cached data when another tab switches accounts', async () => {
    function StudioClients() {
      const { data } = useQuery({
        queryKey: ['clients', 'all'],
        queryFn: () => Promise.resolve(loadSession()?.displayName),
      })
      return <p>{data}</p>
    }
    signIn()
    renderRoutes(
      [
        {
          path: '/',
          element: (
            <RequireAuth>
              <StudioClients />
            </RequireAuth>
          ),
        },
      ],
      '/',
    )
    await screen.findByText('Paola')
    act(() => {
      signIn(3600, { accountId: 'other-account', studioId: 'other-studio', displayName: 'Luca' })
      window.dispatchEvent(new StorageEvent('storage', { key: SESSION_STORAGE_KEY }))
    })
    expect(screen.queryByText('Paola')).not.toBeInTheDocument()
    expect(await screen.findByText('Luca')).toBeInTheDocument()
  })

  it('redirects to /login with ?next when there is no session', async () => {
    const { router } = renderRoutes(routes, '/spese?anno=2025')
    expect(await screen.findByText('Pagina di accesso')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent('/spese?anno=2025')}`)
  })

  it('renders the protected route with a valid session', async () => {
    signIn()
    renderRoutes(routes, '/spese')
    expect(await screen.findByText('Contenuto protetto')).toBeInTheDocument()
  })

  it('treats an expired token as logged out', async () => {
    const session = signIn()
    saveSession({ ...session, expiresAt: Date.now() - 1000 })
    renderRoutes(routes, '/spese')
    expect(await screen.findByText('Pagina di accesso')).toBeInTheDocument()
  })

  it('sends the user to login when the session expires while using the app', async () => {
    signIn()
    const { router } = renderRoutes(routes, '/spese')
    await screen.findByText('Contenuto protetto')

    act(() => {
      expireSession()
    })

    expect(await screen.findByText('Pagina di accesso')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(await screen.findByText('Sessione scaduta')).toBeInTheDocument()
    expect(loadSession()).toBeNull()
  })
})
