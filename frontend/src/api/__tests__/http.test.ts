import { http, HttpResponse } from 'msw'
import { apiFetch, ApiRequestError, NetworkError } from '@/api/http'
import { shouldRetry } from '@/api/queryClient'
import { SESSION_EXPIRED_EVENT, SESSION_STORAGE_KEY } from '@/auth/session'
import { fakeJwt, MOCK_STUDIO_ID } from '@/mocks/handlers/auth'
import { server } from '@/mocks/node'
import { signIn } from '@/test/utils'

describe('apiFetch', () => {
  it('calls /api on the page origin with the bearer token and JSON body', async () => {
    const session = signIn()
    let seen: Request | undefined
    server.use(
      http.post('*/api/echo', async ({ request }) => {
        seen = request.clone()
        return HttpResponse.json({ received: await request.json() })
      }),
    )

    const result = await apiFetch<{ received: unknown }>('/echo', {
      method: 'POST',
      body: { name: 'Mario' },
      query: { a: 1, empty: '', none: undefined },
    })

    expect(result).toEqual({ received: { name: 'Mario' } })
    expect(seen?.url).toBe('http://localhost:3000/api/echo?a=1')
    expect(seen?.headers.get('Authorization')).toBe(`Bearer ${session.accessToken}`)
    expect(seen?.headers.get('Content-Type')).toBe('application/json')
    expect(seen?.headers.get('Accept')).toBe('application/json')
  })

  it('omits the bearer token for public calls and without a session', async () => {
    let auth: string | null = 'unset'
    server.use(
      http.get('*/api/public', ({ request }) => {
        auth = request.headers.get('Authorization')
        return HttpResponse.json([])
      }),
    )
    await apiFetch('/public')
    expect(auth).toBeNull()
  })

  it('returns undefined for 204 No Content', async () => {
    signIn()
    server.use(http.delete('*/api/thing/1', () => new HttpResponse(null, { status: 204 })))
    await expect(apiFetch('/thing/1', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('maps error bodies to ApiRequestError carrying the ApiError', async () => {
    signIn()
    server.use(
      http.post('*/api/clients', () =>
        HttpResponse.json(
          {
            status: 400,
            error: 'Validation Failed',
            message: 'One or more fields are invalid',
            details: ['create.draft.firstName: must not be blank'],
            timestamp: '2025-03-12T09:30:00',
          },
          { status: 400 },
        ),
      ),
    )

    const error = await apiFetch('/clients', { method: 'POST', body: {} }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiRequestError)
    const apiError = error as ApiRequestError
    expect(apiError.status).toBe(400)
    expect(apiError.message).toBe('One or more fields are invalid')
    expect(apiError.details).toEqual(['create.draft.firstName: must not be blank'])
    expect(apiError.isClientError).toBe(true)
  })

  it('tolerates non-JSON error bodies', async () => {
    server.use(http.get('*/api/broken', () => new HttpResponse('Bad gateway', { status: 502 })))
    const error = (await apiFetch('/broken').catch((e: unknown) => e)) as ApiRequestError
    expect(error.status).toBe(502)
    expect(error.apiError).toBeNull()
    expect(shouldRetry(0, error)).toBe(true)
    expect(shouldRetry(1, error)).toBe(false)
  })

  it('ends the session and emits the expired event on 401', async () => {
    signIn()
    const listener = vi.fn()
    window.addEventListener(SESSION_EXPIRED_EVENT, listener)
    server.use(http.get('*/api/clients', () => new HttpResponse(null, { status: 401 })))

    await expect(apiFetch('/clients')).rejects.toMatchObject({ status: 401 })

    expect(listener).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull()
    window.removeEventListener(SESSION_EXPIRED_EVENT, listener)
  })

  it('refreshes a remembered session and retries the failed request once', async () => {
    const refreshToken = 'session-id.secret'
    signIn(0, { refreshToken })
    let clientRequests = 0
    const refreshedAccessToken = fakeJwt('paola@studio.it', 3600)
    server.use(
      http.post('*/api/auth/refresh', async ({ request }) => {
        expect(await request.json()).toEqual({ refreshToken })
        return HttpResponse.json({
          accessToken: refreshedAccessToken,
          expiresInSeconds: 3600,
          refreshToken,
          studioId: MOCK_STUDIO_ID,
          role: 'admin',
          displayName: 'Paola',
          mustChangePassword: false,
        })
      }),
      http.get('*/api/clients', ({ request }) => {
        clientRequests += 1
        if (clientRequests === 1) return new HttpResponse(null, { status: 401 })
        expect(request.headers.get('Authorization')).toBe(`Bearer ${refreshedAccessToken}`)
        return HttpResponse.json([])
      }),
    )

    await expect(apiFetch('/clients')).resolves.toEqual([])
    expect(clientRequests).toBe(2)
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toContain(refreshedAccessToken)
  })

  it('does not retry 4xx errors', () => {
    expect(shouldRetry(0, new ApiRequestError(404, null, 'HTTP 404'))).toBe(false)
  })

  it('does not sign out a new account for a 401 from the previous token', async () => {
    signIn()
    server.use(
      http.get('*/api/clients', () => {
        signIn(3600, { accountId: 'other-account', studioId: 'other-studio' })
        return new HttpResponse(null, { status: 401 })
      }),
    )
    await expect(apiFetch('/clients')).rejects.toMatchObject({ status: 401 })
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toContain('other-studio')
  })

  it('wraps transport failures in NetworkError', async () => {
    server.use(http.get('*/api/down', () => HttpResponse.error()))
    await expect(apiFetch('/down')).rejects.toBeInstanceOf(NetworkError)
  })
})

describe('apiFetch in mock mode', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('resolves requests in-page through the MSW handlers before the network', async () => {
    vi.stubEnv('VITE_API_MOCKS', 'true')
    vi.resetModules()
    const { apiFetch: mockedFetch } = await import('@/api/http')
    const { signIn: mockedSignIn } = await import('@/test/utils')
    mockedSignIn()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    const services = await mockedFetch<{ name: string }[]>('/services')

    expect(services.map((s) => s.name)).toEqual(['Personal training', 'Pilates'])
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })
})
