import { QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { RouterProvider } from 'react-router'
import { createQueryClient } from '@/api/queryClient'
import { AuthProvider } from '@/auth/AuthProvider'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { PrivacyProvider } from '@/privacy/PrivacyProvider'
import { ThemeProvider } from '@/theme/ThemeProvider'
import { DevelopmentBanner } from './DevelopmentBanner'
import { createAppRouter } from './router'

export function App() {
  const [queryClient] = useState(createQueryClient)
  const [router] = useState(createAppRouter)

  return (
    <ThemeProvider>
      <PrivacyProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <TooltipProvider delayDuration={400} skipDelayDuration={200}>
              <DevelopmentBanner />
              <RouterProvider router={router} />
              <Toaster position="top-center" closeButton={false} />
            </TooltipProvider>
          </AuthProvider>
        </QueryClientProvider>
      </PrivacyProvider>
    </ThemeProvider>
  )
}
