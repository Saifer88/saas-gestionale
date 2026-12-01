import { AlertTriangle, Clock, Layers, Plus, X } from 'lucide-react'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { PackageKind } from '@/api/types'
import { ClientCombobox } from '@/components/app/ClientCombobox'
import { EmptyState } from '@/components/app/EmptyState'
import { ListSkeleton } from '@/components/app/ListSkeleton'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SwitchRow } from '@/features/clients/form'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { isAvailable } from './domain/status'
import { PackageRow } from './PackageRow'
import {
  usePackageFilters,
  usePackageFilterSearch,
  usePackageNames,
  usePackages,
  useOpenPackageEditor,
} from './usePackages'

interface PackagesListPaneProps {
  /** Desktop split: the package open in the detail pane. */
  selectedId?: string
  className?: string
}

/** Header `+` menu: Swift "Pacchetto a lezioni" / "Pacchetto a tempo". */
export function NewPackageMenu({ trigger }: { trigger?: ReactNode }) {
  const { t } = useTranslation('packages')
  const openEditor = useOpenPackageEditor()
  const items: { kind: PackageKind; label: string; icon: typeof Layers }[] = [
    { kind: 'LESSONS', label: t('newLessons'), icon: Layers },
    { kind: 'TIME', label: t('newTime'), icon: Clock },
  ]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {trigger ?? (
          <Button
            variant="ghost"
            size="icon"
            className="text-link"
            aria-label={t('newPackage')}
            title={t('newPackage')}
          >
            <Plus className="size-6" aria-hidden="true" />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        {items.map(({ kind, label, icon: Icon }) => (
          <DropdownMenuItem
            key={kind}
            className="min-h-11"
            onSelect={() => {
              openEditor(kind)
            }}
          >
            <Icon aria-hidden="true" />
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Pacchetti list (Swift `PackagesView`): client filter ("Tutti i clienti"), "Solo pacchetti con
 * lezioni disponibili", rows with residue/expiry/badges, newest purchase first.
 */
export function PackagesListPane({ selectedId, className }: PackagesListPaneProps) {
  const { t } = useTranslation(['packages', 'common'])
  const isDesktop = useIsDesktop()
  const packages = usePackages()
  const names = usePackageNames()
  const { clientId, onlyAvailable, setClientId, setOnlyAvailable } = usePackageFilters()
  const filterSearch = usePackageFilterSearch()
  const clientFieldId = useId()
  // One "now" for the pane: rows and the filter agree on what is expired.
  const [now] = useState(() => new Date())

  // Archived clients with packages stay selectable (Swift picker lists every client).
  const clientsWithPackages = useMemo(
    () => [...new Set((packages.data ?? []).map((pkg) => pkg.clientId))],
    [packages.data],
  )

  const visible = useMemo(
    () =>
      (packages.data ?? []).filter(
        (pkg) =>
          (!clientId || pkg.clientId === clientId) && (!onlyAvailable || isAvailable(pkg, now)),
      ),
    [packages.data, clientId, onlyAvailable, now],
  )

  let body: ReactNode
  if (packages.isPending) {
    body = <ListSkeleton rows={6} className="lg:px-2" />
  } else if (packages.isError) {
    body = (
      <EmptyState
        icon={AlertTriangle}
        title={t('list.loadError')}
        description={t('common:errors.generic')}
        action={
          <Button variant="outline" onClick={() => void packages.refetch()}>
            {t('common:actions.retry')}
          </Button>
        }
      />
    )
  } else if (visible.length === 0) {
    body = (
      <EmptyState
        icon={Layers}
        title={t('list.emptyTitle')}
        description={t('list.emptyBody')}
        action={
          <NewPackageMenu
            trigger={
              <Button>
                <Plus aria-hidden="true" />
                {t('newPackage')}
              </Button>
            }
          />
        }
      />
    )
  } else {
    body = (
      <ul aria-label={t('list.label')} className="lg:space-y-0.5 lg:py-1">
        {visible.map((pkg) => (
          <PackageRow
            key={pkg.id}
            pkg={pkg}
            now={now}
            clientName={names.clientName(pkg.clientId)}
            serviceName={names.serviceName(pkg.serviceId)}
            to={`/pacchetti/${pkg.id}${filterSearch}`}
            selected={pkg.id === selectedId}
            viewTransition={!isDesktop}
          />
        ))}
      </ul>
    )
  }

  return (
    <section aria-labelledby="packages-title" className={className}>
      <PageHeader
        title={t('title')}
        titleId="packages-title"
        className="bg-background/95 data-[compact]:border-transparent"
        actions={<NewPackageMenu />}
      />
      <div className="space-y-2 px-4 pt-1 pb-4">
        <div
          role="group"
          aria-label={t('list.filtersLabel')}
          className="divide-y rounded-2xl border bg-card shadow-card"
        >
          <div className="space-y-2 px-4 py-3">
            <label htmlFor={clientFieldId} className="text-sm leading-snug font-medium">
              {t('list.client')}
            </label>
            <div className="flex items-center gap-2">
              <ClientCombobox
                id={clientFieldId}
                className="min-w-0 flex-1"
                value={clientId}
                includeArchived={clientsWithPackages}
                placeholder={t('list.allClients')}
                onChange={setClientId}
              />
              {clientId && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0 text-muted-foreground"
                  aria-label={t('list.showAllClients')}
                  title={t('list.showAllClients')}
                  onClick={() => {
                    setClientId(null)
                  }}
                >
                  <X className="size-5" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
          <SwitchRow
            label={t('list.onlyAvailable')}
            checked={onlyAvailable}
            onCheckedChange={setOnlyAvailable}
          />
        </div>
        <p className="px-1 text-sm leading-snug text-muted-foreground">{t('list.footer')}</p>
      </div>
      <div className="border-t lg:border-t-0">{body}</div>
      {packages.isSuccess && (
        <p
          role="status"
          aria-live="polite"
          className="tabular px-4 pt-3 pb-4 text-xs text-muted-foreground lg:px-5"
        >
          {t('list.count', { count: visible.length })}
        </p>
      )}
    </section>
  )
}
