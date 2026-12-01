import { WifiOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useOnline } from '@/lib/useOnline'

/** The app is online-only: say so clearly when the connection drops. */
export function OfflineBanner() {
  const { t } = useTranslation()
  const online = useOnline()
  if (online) return null
  return (
    <div
      role="status"
      className="pt-safe flex items-center justify-center gap-2 bg-info px-4 py-2 text-center text-sm font-medium text-background"
    >
      <WifiOff className="size-4 shrink-0" aria-hidden="true" />
      <span>{t('status.offline')}</span>
    </div>
  )
}
