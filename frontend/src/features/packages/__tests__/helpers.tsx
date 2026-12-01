import { routes } from '@/app/router'
import { server } from '@/mocks/node'
import { renderRoutes, signIn } from '@/test/utils'

/** Signs in and renders the whole app at `path` (desktop = ≥ 1024px: split + dialogs). */
export function renderPackages(
  path = '/pacchetti',
  { desktop = true }: { desktop?: boolean } = {},
) {
  globalThis.__mediaMatches = (query) => desktop && query.includes('min-width: 1024px')
  // ScrollRestoration calls it; jsdom only logs "not implemented".
  window.scrollTo = () => undefined
  signIn()
  return renderRoutes(routes, path)
}

/** Records the JSON bodies of `POST /api/packages`. Call `server.events.removeAllListeners()` after. */
export function capturePurchases(): Record<string, unknown>[] {
  const bodies: Record<string, unknown>[] = []
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'POST' && new URL(request.url).pathname === '/api/packages') {
      void request
        .clone()
        .json()
        .then((body: unknown) => {
          bodies.push(body as Record<string, unknown>)
        })
    }
  })
  return bodies
}
