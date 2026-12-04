import { useTranslation } from 'react-i18next'
import { ScreenMain } from '@/app/ScreenMain'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { Logo, Wordmark } from '@/components/app/Logo'
import { Button } from '@/components/ui/button'
import { ChangePasswordForm } from '@/features/settings/ChangePasswordForm'
import { safeNext } from './next'
import { useAuth } from './useAuth'

/**
 * "Imposta la tua password": the only screen of an account signed in with a temporary
 * password (first access, or after an admin reset). Replaces the temporary password with the
 * user's own, then continues to `?next` (default: Panoramica).
 */
export function ForcedPasswordPage() {
  const { t } = useTranslation(['auth', 'common'])
  const { session, logout } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  // Opened without needing it (bookmark, back button): nothing to do here.
  if (session && !session.mustChangePassword) {
    return <Navigate to={next} replace />
  }
  return (
    <div className="pt-safe pb-safe pl-safe pr-safe flex min-h-dvh flex-col bg-background">
      <ScreenMain className="flex flex-1 flex-col items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex flex-col items-center text-center">
            <Logo size={56} className="mb-4" />
            <Wordmark size="lg" className="items-center" />
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">
            {t('forced.title')}
          </h1>
          <p className="mt-2 text-[0.9375rem] text-muted-foreground">{t('forced.subtitle')}</p>
          <div className="mt-8">
            <ChangePasswordForm
              forced
              onChanged={() => {
                void navigate(next, { replace: true })
              }}
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            className="mt-3 w-full"
            onClick={() => {
              void logout()
            }}
          >
            {t('forced.logout')}
          </Button>
        </div>
      </ScreenMain>
    </div>
  )
}
