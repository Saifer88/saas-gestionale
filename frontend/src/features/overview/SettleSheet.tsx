import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { Uuid } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useServices } from '@/features/clients/useClients'
import { useLocale } from '@/i18n'
import { formatDateTime } from '@/lib/dates'
import { useSettleLessons, useUnpaidLessons } from './useOverview'

export interface SettleTarget {
  clientId: Uuid
  name: string
}

/**
 * "Salda" (Swift `SettleUnpaidView`): lists the completed single lessons of a client that are
 * not paid yet and, on "Conferma", marks them all as paid (no separate payment record).
 */
export function SettleSheet({
  target,
  onClose,
}: {
  target: SettleTarget | null
  onClose: () => void
}) {
  const { t } = useTranslation(['overview', 'common'])
  const locale = useLocale()
  const lessons = useUnpaidLessons(target?.clientId ?? null)
  const services = useServices(target !== null)
  const serviceNames = new Map(services.data?.map((service) => [service.id, service.name]))
  const settle = useSettleLessons()
  const items = lessons.data ?? []
  const total = items.reduce((sum, lesson) => sum + lesson.priceCents, 0)
  const name = target?.name ?? ''

  const confirm = () => {
    if (!target || items.length === 0) return
    settle.mutate(
      { clientId: target.clientId, participantIds: items.map((lesson) => lesson.participantId) },
      {
        onSuccess: () => {
          toast.success(t('overview:unpaid.settle.success'))
          onClose()
        },
        onError: () => {
          toast.error(t('overview:unpaid.settle.error'))
        },
      },
    )
  }

  return (
    <ResponsiveSheet
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={t('overview:unpaid.settle.title', { name })}
      description={t('overview:unpaid.settle.description')}
      cancelLabel={t('common:actions.cancel')}
      action={
        <Button
          type="button"
          data-testid="settle-confirm"
          disabled={settle.isPending || !lessons.isSuccess || items.length === 0}
          onClick={confirm}
        >
          {t('overview:unpaid.settle.confirm')}
          {lessons.isSuccess && items.length > 0 && (
            <MoneyText cents={total} peek={false} className="text-inherit" />
          )}
        </Button>
      }
    >
      <div data-testid="settle-sheet" aria-busy={lessons.isPending || undefined}>
        {lessons.isPending ? (
          <div role="status" className="space-y-2">
            <span className="sr-only">{t('overview:unpaid.settle.loading')}</span>
            <Skeleton aria-hidden="true" className="h-12 w-full rounded-xl" />
            <Skeleton aria-hidden="true" className="h-12 w-full rounded-xl" />
          </div>
        ) : lessons.isError ? (
          <p role="alert" className="text-[0.9375rem] text-destructive">
            {t('overview:unpaid.settle.loadError')}
          </p>
        ) : items.length === 0 ? (
          <p className="text-[0.9375rem] text-muted-foreground">
            {t('overview:unpaid.settle.empty')}
          </p>
        ) : (
          <>
            <ul className="divide-y rounded-xl border">
              {items.map((lesson) => (
                <li
                  key={lesson.participantId}
                  data-testid="settle-lesson"
                  className="flex items-center gap-3 px-4 py-3"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9375rem] font-medium">
                      {(lesson.serviceId && serviceNames.get(lesson.serviceId)) ??
                        t('overview:unpaid.settle.noService')}
                    </span>
                    <span className="tabular block text-sm text-muted-foreground">
                      {formatDateTime(lesson.startDate, locale)}
                    </span>
                  </span>
                  <MoneyText cents={lesson.priceCents} peek={false} className="text-[0.9375rem]" />
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-baseline justify-between gap-3 rounded-xl bg-muted px-4 py-3">
              <span className="text-[0.9375rem] font-medium">
                {t('overview:unpaid.settle.total')}
              </span>
              <MoneyText cents={total} className="text-xl font-semibold" />
            </div>
          </>
        )}
      </div>
    </ResponsiveSheet>
  )
}
