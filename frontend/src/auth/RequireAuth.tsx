import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './useAuth'

/**
 * Protected routes: without a session, go to `/login?next=<current path>` (plain `/login`
 * after an explicit logout).
 */
export function RequireAuth({ children }: { children?: ReactNode }) {
  const { session, signedOut } = useAuth()
  const location = useLocation()

  if (!session) {
    const next = `${location.pathname}${location.search}`
    const search = !signedOut && next !== '/' ? `?next=${encodeURIComponent(next)}` : ''
    return <Navigate to={`/login${search}`} replace />
  }

  return children ?? <Outlet />
}
