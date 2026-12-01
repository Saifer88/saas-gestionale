import { Users } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Outlet, useParams } from 'react-router'
import { EmptyState } from '@/components/app/EmptyState'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { ClientEditor } from './ClientEditor'
import { ClientsListPane } from './ClientsListPane'

/**
 * `/clienti` layout. ≥ lg: master–detail split (list 360px | detail in the outlet).
 * < lg: the list and the detail are separate pages. The search text lives here, so it
 * survives list → detail → back on mobile too. The client editor (`?editor=`) is mounted
 * here, so it opens from the list and from the detail alike.
 */
export function ClientsLayout() {
  const isDesktop = useIsDesktop()
  const { clientId } = useParams()
  const [query, setQuery] = useState('')

  const list = <ClientsListPane query={query} onQueryChange={setQuery} selectedId={clientId} />

  return (
    <>
      {isDesktop ? (
        <div className="grid grid-cols-[360px_minmax(0,1fr)] lg:-mb-10" data-testid="clients-split">
          <div className="sticky top-0 h-dvh overflow-y-auto overscroll-contain border-r">
            {list}
          </div>
          <div className="min-w-0">
            <Outlet />
          </div>
        </div>
      ) : clientId ? (
        <Outlet />
      ) : (
        list
      )}
      <ClientEditor />
    </>
  )
}

/** Desktop detail pane with no client selected. */
export function ClientsIndex() {
  const { t } = useTranslation('clients')
  return (
    <div className="grid min-h-dvh place-items-center">
      <EmptyState icon={Users} title={t('list.selectTitle')} description={t('list.selectBody')} />
    </div>
  )
}
