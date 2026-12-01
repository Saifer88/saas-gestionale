import { ShieldAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DEFAULT_PATH } from '@/app/sections'
import { EmptyState } from '@/components/app/EmptyState'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { useAuth } from './useAuth'

/** What a non-admin sees at an admin-only URL: a 403 view inside the shell. */
export function ForbiddenView() {
  const { t } = useTranslation('admin')
  return (
    <>
      <PageHeader title={t('title')} />
      <div className="grid min-h-[50dvh] place-items-center">
        <EmptyState
          icon={ShieldAlert}
          title={t('forbidden.title')}
          description={t('forbidden.body')}
          action={
            <Button asChild>
              <Link to={DEFAULT_PATH} replace>
                {t('forbidden.home')}
              </Link>
            </Button>
          }
        />
      </div>
    </>
  )
}

/**
 * Admin-only route: renders the children for `admin` accounts, the 403 view for everyone else.
 * The navigation hides the section from `user` accounts and the backend refuses the calls (403);
 * this guard covers a typed or bookmarked URL.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  if (session?.role !== 'admin') return <ForbiddenView />
  return children
}
