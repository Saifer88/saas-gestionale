import {
  expireSession,
  loadSession,
  PASSWORD_CHANGE_REQUIRED,
  requirePasswordChange,
} from '@/auth/session'
import type { ApiError } from './types'

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE'

export type QueryValue = string | number | boolean | null | undefined

export interface ApiFetchOptions {
  method?: Method
  /** Serialised as JSON. */
  body?: unknown
  query?: Record<string, QueryValue>
  signal?: AbortSignal
  /** Send the bearer token (default `true`). */
  auth?: boolean
}

/** A non-2xx response, carrying the backend {@link ApiError} when the body is one. */
export class ApiRequestError extends Error {
  readonly status: number
  readonly apiError: ApiError | null

  constructor(status: number, apiError: ApiError | null, fallback: string) {
    super(apiError?.message ?? fallback)
    this.name = 'ApiRequestError'
    this.status = status
    this.apiError = apiError
  }

  /** Business error code of the backend (`EMAIL_TAKEN`, `LAST_ADMIN`, …), when present. */
  get code(): string | null {
    return this.apiError?.code ?? null
  }
  get details(): string[] {
    return this.apiError?.details ?? []
  }

  get isClientError(): boolean {
    return this.status >= 400 && this.status < 500
  }
}

/** The request never got a response (offline, DNS, CORS, aborted by the network). */
export class NetworkError extends Error {
  constructor(cause: unknown) {
    super('Network request failed', { cause })
    this.name = 'NetworkError'
  }
}

export function isApiRequestError(error: unknown): error is ApiRequestError {
  return error instanceof ApiRequestError
}

const MOCKS = import.meta.env.VITE_API_MOCKS === 'true'
/** `npm run dev:backend`: real backend, but the endpoints it lacks stay mocked in-page. */
const GAP_MOCKS = !MOCKS && import.meta.env.MODE === 'backend'

/** Resolves a request in-page through the MSW handlers when mocks are on; `undefined` = not handled. */
async function resolveInPage(request: Request): Promise<Response | undefined> {
  if (MOCKS) {
    const { handleMockRequest } = await import('@/mocks/browser')
    return handleMockRequest(request)
  }
  if (GAP_MOCKS) {
    const { handleGapRequest } = await import('@/mocks/browser')
    return handleGapRequest(request)
  }
  return undefined
}

export function apiUrl(path: string, query?: Record<string, QueryValue>): URL {
  const url = new URL(`${window.location.origin}/api${path}`)
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, String(value))
    }
  }
  return url
}

function isApiError(value: unknown): value is ApiError {
  const v = value as Partial<ApiError> | null
  return (
    !!v && typeof v === 'object' && typeof v.status === 'number' && typeof v.message === 'string'
  )
}

async function readApiError(response: Response): Promise<ApiError | null> {
  try {
    const body: unknown = await response.json()
    if (!isApiError(body)) return null
    return { ...body, details: Array.isArray(body.details) ? body.details : [] }
  } catch {
    return null
  }
}

async function sendRequest(request: Request): Promise<Response> {
  try {
    return (await resolveInPage(request.clone())) ?? (await fetch(request))
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new NetworkError(error)
  }
}

export async function throwApiError(
  response: Response,
  requestToken: string | undefined,
): Promise<never> {
  const apiError = await readApiError(response)
  if (requestToken && requestToken === loadSession()?.accessToken) {
    if (response.status === 401) expireSession()
    if (response.status === 403 && apiError?.code === PASSWORD_CHANGE_REQUIRED)
      requirePasswordChange()
  }
  throw new ApiRequestError(response.status, apiError, `HTTP ${response.status}`)
}

/**
 * Calls `/api<path>`: bearer auth, JSON in/out, `undefined` for 204/empty bodies,
 * {@link ApiRequestError} for non-2xx (remembered sessions refresh and retry once on 401).
 */
export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const response = await apiResponse(path, options)
  if (response.status === 204) return undefined as T
  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}

/**
 * Same auth, refresh-on-401 and error handling as {@link apiFetch}, but returns the
 * successful {@link Response} untouched (for file downloads). `accept` sets the Accept header.
 */
export async function apiResponse(
  path: string,
  options: ApiFetchOptions & { accept?: string } = {},
): Promise<Response> {
  const { method = 'GET', body, query, signal, auth = true, accept = 'application/json' } = options
  const headers = new Headers({ Accept: accept })
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  const session = auth ? loadSession() : null
  if (session) headers.set('Authorization', `Bearer ${session.accessToken}`)

  const request = new Request(apiUrl(path, query), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  })

  const retryTemplate = request.clone()
  let response = await sendRequest(request)
  let responseToken = session?.accessToken

  if (response.status === 401 && session?.refreshToken) {
    let latest = loadSession()
    if (latest?.accessToken === session.accessToken) {
      const { refreshRememberedSession } = await import('./auth')
      await refreshRememberedSession()
      latest = loadSession()
    }
    if (latest && latest.accessToken !== session.accessToken) {
      const retryHeaders = new Headers(retryTemplate.headers)
      retryHeaders.set('Authorization', `Bearer ${latest.accessToken}`)
      response = await sendRequest(new Request(retryTemplate, { headers: retryHeaders }))
      responseToken = latest.accessToken
    }
  }

  if (!response.ok) return throwApiError(response, responseToken)
  return response
}
