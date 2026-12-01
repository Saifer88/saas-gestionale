import { routes } from '@/app/router'
import { server } from '@/mocks/node'
import { renderRoutes, signIn } from '@/test/utils'

/** Signs in and renders the app at `path` (desktop ≥ 1024px: grid + dialogs; else phone). */
export function renderAgenda(path = '/agenda', { desktop = false }: { desktop?: boolean } = {}) {
  globalThis.__mediaMatches = (query) => desktop && query.includes('min-width: 1024px')
  // ScrollRestoration calls it; jsdom only logs "not implemented".
  window.scrollTo = () => undefined
  signIn()
  return renderRoutes(routes, path)
}

export interface CapturedRequest {
  method: string
  path: string
  body: unknown
}

/** Records every API request (method, path, JSON body). Call `server.events.removeAllListeners()` after. */
export function captureRequests(): CapturedRequest[] {
  const requests: CapturedRequest[] = []
  server.events.on('request:start', ({ request }) => {
    const entry: CapturedRequest = {
      method: request.method,
      path: new URL(request.url).pathname,
      body: undefined,
    }
    requests.push(entry)
    if (request.method !== 'GET' && request.method !== 'DELETE') {
      void request
        .clone()
        .json()
        .then((body: unknown) => {
          entry.body = body
        })
        .catch(() => undefined)
    }
  })
  return requests
}
