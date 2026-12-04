import { useTranslation } from 'react-i18next'
import { buildInfo } from '@/lib/buildInfo'

export function DevelopmentBanner() {
  const { t } = useTranslation()
  if (buildInfo.kind !== 'dev') return null
  return (
    <div className="sticky top-0 z-40 bg-amber-900 px-4 py-1 text-center text-xs font-semibold text-white">
      {t('status.developmentBuild', { commit: buildInfo.commit })}
    </div>
  )
}
