import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { LoginPage } from '@/auth/LoginPage'
import { loadSession } from '@/auth/session'
import { server } from '@/mocks/node'
import { renderRoutes } from '@/test/utils'

function renderLogin(path = '/login') {
  return renderRoutes(
    [
      { path: '/login', element: <LoginPage /> },
      { path: '/panoramica', element: <p>Panoramica</p> },
      { path: '/spese', element: <p>Elenco spese</p> },
    ],
    path,
  )
}

describe('LoginPage', () => {
  it('validates email and password before calling the API', async () => {
    renderLogin()
    await userEvent.click(screen.getByRole('button', { name: 'Accedi' }))

    expect(await screen.findByText('Inserisci la tua email.')).toBeInTheDocument()
    expect(screen.getByText('Inserisci la password.')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')

    await userEvent.type(screen.getByLabelText('Email'), 'non-una-email')
    await userEvent.click(screen.getByRole('button', { name: 'Accedi' }))
    expect(await screen.findByText('Inserisci un indirizzo email valido.')).toBeInTheDocument()
    expect(loadSession()).toBeNull()
  })

  it('logs in with the mock API and goes to ?next', async () => {
    const { router } = renderLogin('/login?next=%2Fspese')
    await userEvent.type(screen.getByLabelText('Email'), 'paola@studio.it')
    await userEvent.type(screen.getByLabelText('Password'), 'segreta123')
    await userEvent.click(screen.getByRole('button', { name: 'Accedi' }))

    expect(await screen.findByText('Elenco spese')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/spese')
    expect(loadSession()).toMatchObject({ displayName: 'Paola', role: 'admin' })
  })

  it('stores a persistent refresh credential when "Restare connessi" is selected', async () => {
    renderLogin()
    await userEvent.type(screen.getByLabelText('Email'), 'paola@studio.it')
    await userEvent.type(screen.getByLabelText('Password'), 'segreta123')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Restare connessi' }))
    await userEvent.click(screen.getByRole('button', { name: 'Accedi' }))

    expect(await screen.findByText('Panoramica')).toBeInTheDocument()
    expect(loadSession()).toMatchObject({ displayName: 'Paola' })
    expect(loadSession()?.refreshToken).toEqual(expect.any(String))
  })

  it('ignores unsafe next values', async () => {
    renderLogin('/login?next=%2F%2Fevil.example')
    await userEvent.type(screen.getByLabelText('Email'), 'paola@studio.it')
    await userEvent.type(screen.getByLabelText('Password'), 'segreta123')
    await userEvent.click(screen.getByRole('button', { name: 'Accedi' }))
    expect(await screen.findByText('Panoramica')).toBeInTheDocument()
  })

  it('shows invalid credentials on 401', async () => {
    server.use(http.post('*/api/auth/login', () => new HttpResponse(null, { status: 401 })))
    renderLogin()
    await userEvent.type(screen.getByLabelText('Email'), 'paola@studio.it')
    await userEvent.type(screen.getByLabelText('Password'), 'sbagliata')
    await userEvent.click(screen.getByRole('button', { name: 'Accedi' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Email o password non corretti.')
    await waitFor(() => {
      expect(screen.getByLabelText('Password')).toHaveFocus()
    })
  })

  it('reveals and hides the password', async () => {
    renderLogin()
    const input = screen.getByLabelText('Password')
    expect(input).toHaveAttribute('type', 'password')
    await userEvent.click(screen.getByRole('button', { name: 'Mostra password' }))
    expect(input).toHaveAttribute('type', 'text')
    await userEvent.click(screen.getByRole('button', { name: 'Nascondi password' }))
    expect(input).toHaveAttribute('type', 'password')
  })
})
