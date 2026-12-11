import { ArrowDownToLine, Hourglass, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { useUpdateStatus, type UpdateStatus } from './updateStatus'
import './update-banner.css'

const LEAVE_MS = 220

/**
 * App update progress (download → waiting for open forms/sheets → applying and reload).
 * A live status region, never a dialog: an open dialog would itself hold the update back.
 */
export function UpdateBanner() {
  const { t } = useTranslation()
  const status = useUpdateStatus()
  // Keep the last visible state while sliding out.
  const [shown, setShown] = useState<Exclude<UpdateStatus, { phase: 'idle' }> | null>(null)
  const [leaving, setLeaving] = useState(false)
  if (status.phase !== 'idle' && status !== shown) {
    setShown(status)
    setLeaving(false)
  }
  if (status.phase === 'idle' && shown && !leaving) setLeaving(true)

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => {
      setShown(null)
      setLeaving(false)
    }, LEAVE_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [leaving])

  if (!shown) return null

  const known = shown.phase === 'downloading' && shown.total > 0
  const percent =
    shown.phase === 'downloading'
      ? known
        ? Math.min(100, Math.round((shown.done / shown.total) * 100))
        : null
      : 100
  const Icon =
    shown.phase === 'downloading'
      ? ArrowDownToLine
      : shown.phase === 'waiting'
        ? Hourglass
        : RefreshCw
  const title = t(`pwa.${shown.phase}.title`)
  const body =
    shown.phase === 'downloading'
      ? known
        ? t('pwa.downloading.body')
        : t('pwa.downloading.preparing')
      : t(`pwa.${shown.phase}.body`)

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="update-banner"
      data-phase={shown.phase}
      data-leaving={leaving || undefined}
      className="update-banner pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.75rem)] z-[60] flex justify-center px-4"
    >
      <div className="w-full max-w-sm rounded-2xl border bg-card/95 p-3 shadow-float backdrop-blur-md">
        <div className="flex items-center gap-3">
          <span
            className={cn(
              'grid size-9 shrink-0 place-items-center rounded-full',
              shown.phase === 'waiting' ? 'bg-warning/15 text-warning' : 'bg-primary/12 text-link',
            )}
          >
            <Icon
              className="update-banner-icon size-[1.125rem]"
              data-spin={shown.phase === 'applying' || undefined}
              data-bob={shown.phase === 'downloading' || undefined}
              aria-hidden="true"
            />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm leading-snug font-semibold">{title}</p>
            <p className="text-xs leading-snug text-muted-foreground">{body}</p>
          </div>
        </div>
        <div className="mt-2.5 flex items-center gap-2.5">
          <div
            role="progressbar"
            aria-label={t('pwa.progressLabel')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent ?? undefined}
            className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={cn(
                'update-banner-fill h-full rounded-full',
                shown.phase === 'waiting' ? 'bg-warning' : 'bg-primary',
              )}
              data-indeterminate={percent === null || undefined}
              data-shimmer={shown.phase === 'applying' || undefined}
              style={{ width: `${percent ?? 0}%` }}
            />
          </div>
          {percent !== null && (
            <span
              aria-hidden="true"
              data-testid="update-banner-percent"
              className="w-9 shrink-0 text-right text-xs font-semibold tabular-nums text-muted-foreground"
            >
              {percent}%
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
