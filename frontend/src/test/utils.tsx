import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import type { TokenResponse } from '@/api/types'
import { AuthProvider } from '@/auth/AuthProvider'
import { saveSession, sessionFromToken, type Session } from '@/auth/session'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { fakeJwt, MOCK_STUDIO_ID } from '@/mocks/handlers/auth'
import { PrivacyProvider } from '@/privacy/PrivacyProvider'
import { ThemeProvider } from '@/theme/ThemeProvider'

export function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  })
}

/** Stores a valid mock session (as after a successful login). */
export function signIn(
  expiresInSeconds = 3600,
  { accountId, ...overrides }: Partial<TokenResponse> & { accountId?: string } = {},
): Session {
  const session = sessionFromToken({
    accessToken: fakeJwt('paola@studio.it', expiresInSeconds, {
      sub: accountId,
      studioId: overrides.studioId,
      role: overrides.role === 'user' ? 'user' : 'admin',
      name: overrides.displayName,
      mcp: overrides.mustChangePassword,
    }),
    expiresInSeconds,
    studioId: MOCK_STUDIO_ID,
    role: 'admin',
    displayName: 'Paola',
    mustChangePassword: false,
    ...overrides,
  })
  saveSession(session)
  return session
}

export function Providers({ children, client }: { children: ReactNode; client?: QueryClient }) {
  return (
    <ThemeProvider>
      <PrivacyProvider>
        <QueryClientProvider client={client ?? createTestQueryClient()}>
          <AuthProvider>
            <TooltipProvider>
              {children}
              <Toaster />
            </TooltipProvider>
          </AuthProvider>
        </QueryClientProvider>
      </PrivacyProvider>
    </ThemeProvider>
  )
}

export function renderWithProviders(ui: ReactElement) {
  return render(<Providers>{ui}</Providers>)
}

/** Renders routes in a memory router inside every app provider. */
export function renderRoutes(routes: RouteObject[], initialPath: string) {
  const router = createMemoryRouter(routes, { initialEntries: [initialPath] })
  const result = render(
    <Providers>
      <RouterProvider router={router} />
    </Providers>,
  )
  return { ...result, router }
}
