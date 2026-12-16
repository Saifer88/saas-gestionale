import { AlertTriangle, Layers, Plus, Search, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { AddFab } from '@/components/app/AddFab'
import { EmptyState } from '@/components/app/EmptyState'
import { ListSkeleton } from '@/components/app/ListSkeleton'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/cn'
import { key } from '@/lib/text'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { isAvailable } from './domain/status'
import { hasIssue, PACKAGE_ISSUES } from './domain/summary'
import { PackagesSummary } from './PackagesSummary'
import { PackageRow } from './PackageRow'
import {
  usePackageFilters,
  usePackageFilterSearch,
  usePackageNames,
  usePackages,
  useOpenPackageEditor,
  type PackageFilterMode,
} from './usePackages'

/** Like Spese: the search appears once the list is long enough to need it. */
const SEARCH_FROM = 8
const MODES: readonly PackageFilterMode[] = ['active', 'all', ...PACKAGE_ISSUES]

interface PackagesListPaneProps {
  /** Desktop split: the package open in the detail pane. */
  selectedId?: string
  className?: string
}

/**
 * "Assegna pacchetto": opens the editor straight away on "A lezioni" (the most common kind);
 * the editor itself switches to "A tempo".
 */
export function NewPackageButton({ variant = 'header' }: { variant?: 'header' | 'fab' | 'cta' }) {
  const { t } = useTranslation('packages')
  const openEditor = useOpenPackageEditor()
  const open = () => {
    openEditor('LESSONS')
  }
  if (variant === 'fab') return <AddFab label={t('newPackage')} onClick={open} />
  if (variant === 'cta')
    return (
      <Button onClick={open}>
        <Plus aria-hidden="true" />
        {t('newPackage')}
      </Button>
    )
  return (
    <Button
      variant="ghost"
      size="icon"
      className="text-link"
      aria-label={t('newPackage')}
      title={t('newPackage')}
      onClick={open}
    >
      <Plus className="size-6" aria-hidden="true" />
    </Button>
  )
}

/**
 * Pacchetti list (Swift `PackagesView`), laid out like Spese: the summary on top, then
 * single-choice filter chips ("Attivi" by default, "Tutti", "Da pagare", …) and a search by
 * client or service; `?cliente=` (from Panoramica and the client page) shows as a removable
 * chip. Rows with residue/expiry/badges, newest purchase first.
 */
export function PackagesListPane({ selectedId, className }: PackagesListPaneProps) {
  const { t } = useTranslation(['packages', 'common'])
  const packages = usePackages()
  const names = usePackageNames()
  const { clientId, onlyAvailable, issue, setClientId, modeSearch } = usePackageFilters()
  const mode: PackageFilterMode = issue ?? (onlyAvailable ? 'active' : 'all')
  const [search, setSearch] = useState('')
  const filterSearch = usePackageFilterSearch()
  // One "now" for the pane: rows and the filter agree on what is expired.
  const [now] = useState(() => new Date())

  const isDesktop = useIsDesktop()
  // The summary follows the client filter; its issue filter then narrows the list.
  const ofClient = useMemo(
    () => (packages.data ?? []).filter((pkg) => !clientId || pkg.clientId === clientId),
    [packages.data, clientId],
  )
  const visible = useMemo(() => {
    const needle = key(search.trim())
    return ofClient.filter(
      (pkg) =>
        (issue ? hasIssue(pkg, issue, now) : !onlyAvailable || isAvailable(pkg, now)) &&
        (!needle ||
          key(`${names.clientName(pkg.clientId)} ${names.serviceName(pkg.serviceId)}`).includes(
            needle,
          )),
    )
  }, [ofClient, issue, onlyAvailable, now, search, names])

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
        action={<NewPackageButton variant="cta" />}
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
        info={t('list.footer')}
        className="bg-background/95 data-[compact]:border-transparent"
        actions={isDesktop && <NewPackageButton />}
      />
      {!isDesktop && visible.length > 0 && <NewPackageButton variant="fab" />}
      <div className="space-y-2 px-4 pt-1 pb-4">
        {packages.isSuccess && packages.data.length > 0 && (
          <PackagesSummary packages={ofClient} now={now} className="mb-6" />
        )}
        {packages.isSuccess && packages.data.length > 0 && (
          <>
            <nav aria-label={t('list.filtersLabel')} className="flex flex-wrap gap-2">
              {clientId && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-9 rounded-full border-primary px-3.5 text-sm"
                  aria-label={t('list.showAllClients')}
                  onClick={() => {
                    setClientId(null)
                  }}
                >
                  {t('list.clientFilter', { name: names.clientName(clientId) })}
                  <X className="size-4" aria-hidden="true" />
                </Button>
              )}
              {MODES.map((value) => {
                const active = mode === value
                return (
                  <Link
                    key={value}
                    to={{ search: modeSearch(value) }}
                    replace
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm font-medium transition-colors',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'bg-card text-foreground hover:bg-accent',
                    )}
                  >
                    {value === 'active'
                      ? t('list.onlyAvailable')
                      : value === 'all'
                        ? t('list.filterAll')
                        : t(`filter.${value}`)}
                  </Link>
                )
              })}
            </nav>
            {ofClient.length >= SEARCH_FROM && (
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 size-[1.125rem] -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  aria-label={t('list.search')}
                  placeholder={t('list.search')}
                  enterKeyHint="search"
                  autoComplete="off"
                  value={search}
                  className="pl-10"
                  onChange={(event) => {
                    setSearch(event.target.value)
                  }}
                />
              </div>
            )}
          </>
        )}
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
