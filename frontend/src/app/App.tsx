import { useState } from 'react'
import { RouterProvider } from 'react-router'
import { AuthProvider } from '@/auth/AuthProvider'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { PrivacyProvider } from '@/privacy/PrivacyProvider'
import { ThemeProvider } from '@/theme/ThemeProvider'
import { UpdateBanner } from '@/features/pwa/UpdateBanner'
import { DevelopmentBanner } from './DevelopmentBanner'
import { createAppRouter } from './router'

export function App() {
  const [router] = useState(createAppRouter)

  return (
    <ThemeProvider>
      <PrivacyProvider>
        <AuthProvider>
          <TooltipProvider delayDuration={400} skipDelayDuration={200}>
            <DevelopmentBanner />
            <RouterProvider router={router} />
            <Toaster position="top-center" closeButton={false} />
            <UpdateBanner />
          </TooltipProvider>
        </AuthProvider>
      </PrivacyProvider>
    </ThemeProvider>
  )
}
