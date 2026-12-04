import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isRouteErrorResponse, useRouteError } from 'react-router'
import { EmptyState } from '@/components/app/EmptyState'
import { Button } from '@/components/ui/button'
import { NotFound } from './NotFound'
import { ScreenMain } from './ScreenMain'

/** Router error boundary: unexpected render/loader errors. */
export function RouteError() {
  const { t } = useTranslation()
  const error = useRouteError()

  if (isRouteErrorResponse(error) && error.status === 404)
    return (
      <ScreenMain>
        <NotFound />
      </ScreenMain>
    )

  if (import.meta.env.DEV) console.error(error)

  return (
    <ScreenMain className="grid min-h-dvh place-items-center">
      <EmptyState
        icon={TriangleAlert}
        title={t('errors.routeTitle')}
        description={t('errors.routeBody')}
        action={
          <Button
            onClick={() => {
              window.location.reload()
            }}
          >
            {t('actions.reload')}
          </Button>
        }
      />
    </ScreenMain>
  )
}
