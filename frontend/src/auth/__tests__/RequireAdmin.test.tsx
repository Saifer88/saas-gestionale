import { screen } from '@testing-library/react'
import { RequireAdmin } from '@/auth/RequireAdmin'
import { RequireAuth } from '@/auth/RequireAuth'
import { renderRoutes, signIn } from '@/test/utils'

const routes = [
  { path: '/login', element: <p>Pagina di accesso</p> },
  { path: '/panoramica', element: <p>Panoramica</p> },
  {
    element: <RequireAuth />,
    children: [
      {
        path: '/utenti',
        element: (
          <RequireAdmin>
            <p>Gestione utenti</p>
          </RequireAdmin>
        ),
      },
    ],
  },
]

describe('RequireAdmin', () => {
  beforeEach(() => {
    window.scrollTo = () => undefined
  })

  it('renders the section for an admin', async () => {
    signIn()
    renderRoutes(routes, '/utenti')
    expect(await screen.findByText('Gestione utenti')).toBeInTheDocument()
  })

  it('shows the 403 view to a user account, with a way back', async () => {
    signIn(3600, { role: 'user', displayName: 'Luca' })
    renderRoutes(routes, '/utenti')
    expect(await screen.findByText('Non hai accesso a questa sezione')).toBeInTheDocument()
    expect(
      screen.getByText('Solo gli amministratori possono gestire utenti e studi.'),
    ).toBeVisible()
    expect(screen.queryByText('Gestione utenti')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Vai alla Panoramica' })).toHaveAttribute(
      'href',
      '/panoramica',
    )
  })

  it('sends an anonymous visitor to the login (RequireAuth first)', async () => {
    renderRoutes(routes, '/utenti')
    expect(await screen.findByText('Pagina di accesso')).toBeInTheDocument()
  })
})
