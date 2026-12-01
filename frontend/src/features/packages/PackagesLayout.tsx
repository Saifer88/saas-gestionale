import { Layers } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Outlet, useParams } from 'react-router'
import { EmptyState } from '@/components/app/EmptyState'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { PackageEditor } from './PackageEditor'
import { PackagesListPane } from './PackagesListPane'

/**
 * `/pacchetti` layout (same pattern as Clienti). ≥ lg: master–detail split (list 360px |
 * detail in the outlet). < lg: list and detail are separate pages. The package editor
 * (`?pacchetto=`) is mounted here, so it opens from the list and from the detail alike.
 */
export function PackagesLayout() {
  const isDesktop = useIsDesktop()
  const { packageId } = useParams()
  const list = <PackagesListPane selectedId={packageId} />
  return (
    <>
      {isDesktop ? (
        <div
          className="grid grid-cols-[360px_minmax(0,1fr)] lg:-mb-10"
          data-testid="packages-split"
        >
          <div className="sticky top-0 h-dvh overflow-y-auto overscroll-contain border-r">
            {list}
          </div>
          <div className="min-w-0">
            <Outlet />
          </div>
        </div>
      ) : packageId ? (
        <Outlet />
      ) : (
        list
      )}
      <PackageEditor />
    </>
  )
}

/** Desktop detail pane with no package selected. */
export function PackagesIndex() {
  const { t } = useTranslation('packages')
  return (
    <div className="grid min-h-dvh place-items-center">
      <EmptyState icon={Layers} title={t('list.selectTitle')} description={t('list.selectBody')} />
    </div>
  )
}
