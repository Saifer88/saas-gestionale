import { AlertTriangle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '@/components/app/EmptyState'
import { ListSkeleton } from '@/components/app/ListSkeleton'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { useNow } from '@/features/agenda/useNow'
import { toLocalDate } from '@/lib/dates'
import { ConversionsTable } from './ConversionsTable'
import { useOverview } from './useOverview'

/** `/conversioni`: the conversion table as its own page (menu and sidebar). */
export function ConversionsPage() {
  const { t } = useTranslation(['overview', 'common'])
  const today = toLocalDate(useNow())
  // Same query as the current month of Panoramica: the parameters do not depend on the period.
  const overview = useOverview(today, today)
  return (
    <>
      <PageHeader title={t('conversions.title')} subtitle={t('conversions.scope')} />
      <div className="mx-auto max-w-[1200px] px-4 pb-8 lg:px-8">
        {overview.isPending ? (
          <ListSkeleton />
        ) : overview.isError ? (
          <EmptyState
            icon={AlertTriangle}
            title={t('loadError')}
            description={t('common:errors.generic')}
            action={
              <Button type="button" variant="outline" onClick={() => void overview.refetch()}>
                {t('common:actions.retry')}
              </Button>
            }
          />
        ) : (
          <div className="rounded-2xl border bg-card p-2 shadow-card sm:p-4">
            <ConversionsTable conversions={overview.data.conversions} />
          </div>
        )}
      </div>
    </>
  )
}
