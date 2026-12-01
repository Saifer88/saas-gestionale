import { routes } from '@/app/router'
import { seedIds } from '@/mocks/seed'
import { renderRoutes, signIn } from '@/test/utils'

export const { accounts, studios } = seedIds.adminArea

/** Signs in as the demo admin and renders the whole app at `path` (≥ 1024px: dialogs). */
export function renderAdmin(path = '/utenti', { desktop = true }: { desktop?: boolean } = {}) {
  globalThis.__mediaMatches = (query) => desktop && query.includes('min-width: 1024px')
  // ScrollRestoration calls it; jsdom only logs "not implemented".
  window.scrollTo = () => undefined
  signIn(3600, { accountId: accounts.paola })
  return renderRoutes(routes, path)
}
