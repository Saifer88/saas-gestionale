import { useQueryClient } from '@tanstack/react-query'
import { Loader2, RotateCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { packageKeys } from '@/api/packages'
import { isApiRequestError, NetworkError } from '@/api/http'
import type { LessonPackage } from '@/api/types'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { WarningTriangle } from '@/features/alerts/AlertMarker'
import { formatDay } from '@/lib/dates'
import { useAmountFormatter } from '@/privacy/usePrivacy'
import { renewalDraft } from './domain/status'
import { usePurchasePackage } from './usePackages'

/**
 * Booking with a used-up package (completed + booked lessons = capacity): offers to buy the
 * same package again, unpaid, and hands the new package over to be selected. The unpaid
 * price then shows in Panoramica › Da incassare like any other unpaid package.
 */
export function PackageRenewal({
  pkg,
  clientName,
  serviceName,
  disabled = false,
  message,
  confirmHint,
  onCreated,
}: {
  pkg: LessonPackage
  clientName: string
  serviceName: string
  disabled?: boolean
  /** Why it is offered (default: the package has ended). */
  message?: string
  /** What happens to the new package (default: selected for this appointment). */
  confirmHint?: string
  onCreated: (created: LessonPackage) => void
}) {
  const { t } = useTranslation(['packages', 'common'])
  const formatAmount = useAmountFormatter()
  const queryClient = useQueryClient()
  const purchase = usePurchasePackage()
  const [confirm, setConfirm] = useState(false)
  const draft = renewalDraft(pkg, new Date())
  const summary = [
    t('renewal.lessons', { count: pkg.capacity }),
    serviceName,
    formatAmount(pkg.priceCents),
    draft.expiresOn && t('renewal.until', { date: formatDay(draft.expiresOn) }),
    t('renewal.unpaid'),
  ]
    .filter(Boolean)
    .join(' · ')

  const create = async () => {
    setConfirm(false)
    try {
      const created = await purchase.mutateAsync(renewalDraft(pkg, new Date()))
      // Listed at once, so the package select can show it before the refetch.
      queryClient.setQueryData<LessonPackage[]>(packageKeys.list(null), (current) =>
        current && !current.some((item) => item.id === created.id) ? [created, ...current] : current,
      )
      onCreated(created)
      toast.success(t('renewal.created'))
    } catch (error) {
      toast.error(t('renewal.error'), {
        description:
          error instanceof NetworkError
            ? t('common:errors.network')
            : isApiRequestError(error) && error.isClientError
              ? error.message
              : t('common:errors.generic'),
      })
    }
  }

  return (
    <div
      data-testid="package-renewal"
      className="my-3 rounded-xl border border-yellow-500/40 bg-yellow-400/10 p-3 text-sm"
    >
      <p className="flex items-start gap-2">
        <WarningTriangle className="mt-0.5 size-4" />
        <span>
          {message ??
            t('renewal.ended', {
              name: clientName,
              used: pkg.usedCredits,
              booked: pkg.bookedCredits,
              capacity: pkg.capacity,
            })}
        </span>
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-2 w-full sm:w-auto"
        disabled={disabled || purchase.isPending}
        onClick={() => setConfirm(true)}
      >
        {purchase.isPending ? (
          <Loader2 className="motion-safe:animate-spin" aria-hidden="true" />
        ) : (
          <RotateCw aria-hidden="true" />
        )}
        {t('renewal.action')}
      </Button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('renewal.confirmTitle', { name: clientName })}
        description={
          <>
            <span className="block font-medium text-foreground">{summary}</span>
            <span className="mt-2 block">{confirmHint ?? t('renewal.confirmDescription')}</span>
          </>
        }
        confirmLabel={t('renewal.confirm')}
        cancelLabel={t('common:actions.cancel')}
        onConfirm={() => void create()}
      />
    </div>
  )
}
