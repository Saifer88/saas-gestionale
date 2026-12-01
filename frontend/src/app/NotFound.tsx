import { Compass } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { EmptyState } from '@/components/app/EmptyState'
import { Button } from '@/components/ui/button'
import { DEFAULT_PATH } from './sections'

export function NotFound() {
  const { t } = useTranslation()
  return (
    <div className="grid min-h-[60dvh] place-items-center">
      <EmptyState
        icon={Compass}
        title={t('errors.notFoundTitle')}
        description={t('errors.notFoundBody')}
        action={
          <Button asChild>
            <Link to={DEFAULT_PATH} replace>
              {t('actions.goHome')}
            </Link>
          </Button>
        }
      />
    </div>
  )
}
