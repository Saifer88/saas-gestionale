import { routes } from '@/app/router'
import { getDb } from '@/mocks/db'
import { renderRoutes, signIn } from '@/test/utils'

/** Signs in and renders the whole app at `path` (desktop = ≥ 1024px split layout). */
export function renderClients(path: string, { desktop = false }: { desktop?: boolean } = {}) {
  globalThis.__mediaMatches = (query) => desktop && query.includes('min-width: 1024px')
  // ScrollRestoration calls it; jsdom only logs "not implemented".
  window.scrollTo = () => undefined
  signIn()
  return renderRoutes(routes, path)
}

export function mockClient(id: string) {
  const client = getDb().clients.find((item) => item.id === id)
  if (!client) throw new Error(`no mock client ${id}`)
  return client
}
