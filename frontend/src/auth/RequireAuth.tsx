import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { forcedPasswordUrl, FORCED_PASSWORD_PATH } from './next'
import { useAuth } from './useAuth'

/**
 * Protected routes: without a session, go to `/login?next=<current path>` (plain `/login`
 * after an explicit logout). A session that must replace its temporary password can only use
 * the forced-password route: everything else redirects there.
 */
export function RequireAuth({ children }: { children?: ReactNode }) {
  const { session, signedOut } = useAuth()
  const location = useLocation()

  if (!session) {
    const next = `${location.pathname}${location.search}`
    const search = !signedOut && next !== '/' ? `?next=${encodeURIComponent(next)}` : ''
    return <Navigate to={`/login${search}`} replace />
  }

  if (session.mustChangePassword && location.pathname !== FORCED_PASSWORD_PATH) {
    return <Navigate to={forcedPasswordUrl(`${location.pathname}${location.search}`)} replace />
  }
  return children ?? <Outlet />
}
