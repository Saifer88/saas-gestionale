import type { TrainingService } from '@/api/types'
import { routes } from '@/app/router'
import { getDb } from '@/mocks/db'
import { renderRoutes, signIn } from '@/test/utils'

/** Signs in and renders the whole app at `path` (desktop = ≥ 1024px: dialogs). */
export function renderServices(path = '/servizi', { desktop = true }: { desktop?: boolean } = {}) {
  globalThis.__mediaMatches = (query) => desktop && query.includes('min-width: 1024px')
  // ScrollRestoration calls it; jsdom only logs "not implemented".
  window.scrollTo = () => undefined
  signIn()
  return renderRoutes(routes, path)
}

export function mockService(name: string): TrainingService {
  const service = getDb().services.find((item) => item.name === name)
  if (!service) throw new Error(`no mock service ${name}`)
  return service
}
