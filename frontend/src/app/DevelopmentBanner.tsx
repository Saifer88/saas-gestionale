import { useTranslation } from 'react-i18next'
import { buildInfo } from '@/lib/buildInfo'

export function DevelopmentBanner() {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const measure = () => {
      document.documentElement.style.setProperty(
        '--app-banner-height',
        `${node.getBoundingClientRect().height}px`,
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => {
      observer.disconnect()
      document.documentElement.style.removeProperty('--app-banner-height')
    }
  }, [])
  if (buildInfo.kind !== 'dev') return null
  return (
    <div
      ref={ref}
      data-testid="development-banner"
      className="sticky top-0 z-40 bg-amber-900 px-4 py-1 text-center text-xs font-semibold text-white"
    >
      {t('status.developmentBuild', { commit: buildInfo.commit })}
    </div>
  )
}
import { useLayoutEffect, useRef } from 'react'
