import { AlertTriangle, Dumbbell, Plus, Search, SearchX, XCircle } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import type { TrainingService } from '@/api/types'
import { EmptyState } from '@/components/app/EmptyState'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { SwitchRow } from '@/features/clients/form'
import { usablePackageServiceIds } from '@/features/packages/domain/status'
import { usePackages } from '@/features/packages/usePackages'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { byServiceName, matchesService } from './domain/search'
import { ServiceCard } from './ServiceCard'
import { SERVICE_PARAM, ServiceEditor } from './ServiceEditor'
import { useArchiveService, useRestoreService, useServices } from './useServices'

const UNDO_MS = 5000
/** `?archiviati=1`: the switch "Mostra anche i servizi archiviati" (survives reload/back). */
const ARCHIVED_PARAM = 'archiviati'

/**
 * Servizi e tariffe (Swift `ServicesView`): name search, "Mostra anche i servizi archiviati",
 * one card per service with its rates, editor sheet. Archive replaces the Swift delete and
 * can be undone from the toast. Mobile: one column; desktop: 2-3 column grid.
 */
export function ServicesPage() {
  const { t } = useTranslation(['services', 'common'])
  const services = useServices()
  const needsPackages = services.data?.some((service) => service.importedPackagesOnly) ?? false
  const packages = usePackages(needsPackages)
  const editor = useSearchParamSheet(SERVICE_PARAM)
  const archive = useArchiveService()
  const restore = useRestoreService()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const showArchived = params.get(ARCHIVED_PARAM) === '1'

  const setShowArchived = (show: boolean) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (show) next.set(ARCHIVED_PARAM, '1')
        else next.delete(ARCHIVED_PARAM)
        return next
      },
      { replace: true },
    )
  }

  const visible = useMemo(() => {
    const usable = usablePackageServiceIds(packages.data ?? [])
    return (services.data ?? [])
      .filter((service) => matchesService(service, query, showArchived, usable))
      .sort(byServiceName)
  }, [services.data, packages.data, query, showArchived])

  const openService = (service: TrainingService) => {
    editor.open(service.id)
  }
  const openNew = () => {
    editor.open('new')
  }

  const restoreService = (service: TrainingService, announce: boolean) => {
    restore.mutateAsync(service).then(
      () => {
        if (announce) toast(t('archive.restored'), { description: service.name })
      },
      () => {
        toast.error(t('archive.restoreFailed'))
      },
    )
  }

  const archiveService = (service: TrainingService) => {
    // mutateAsync: per-call `mutate` callbacks are dropped when another call starts.
    archive.mutateAsync(service).then(
      () => {
        toast(t('archive.done'), {
          description: service.name,
          duration: UNDO_MS,
          action: {
            label: t('archive.undo'),
            onClick: () => {
              restoreService(service, false)
            },
          },
        })
      },
      () => {
        toast.error(t('archive.failed'))
      },
    )
  }

  let body: ReactNode
  if (services.isPending || (needsPackages && packages.isPending)) {
    body = (
      <div role="status" aria-live="polite" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <span className="sr-only">{t('common:status.loading')}</span>
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-40 rounded-2xl" />
        ))}
      </div>
    )
  } else if (services.isError || (needsPackages && packages.isError)) {
    body = (
      <EmptyState
        icon={AlertTriangle}
        title={t('list.loadError')}
        description={t('common:errors.generic')}
        action={
          <Button
            variant="outline"
            onClick={() => void (services.isError ? services.refetch() : packages.refetch())}
          >
            {t('common:actions.retry')}
          </Button>
        }
      />
    )
  } else if (visible.length === 0 && query.trim()) {
    body = (
      <EmptyState
        icon={SearchX}
        title={t('list.noResultsTitle')}
        description={t('list.noResultsBody')}
      />
    )
  } else if (visible.length === 0) {
    body = (
      <EmptyState
        icon={Dumbbell}
        title={t('list.emptyTitle')}
        description={t('list.emptyBody')}
        action={
          <Button onClick={openNew}>
            <Plus aria-hidden="true" />
            {t('newService')}
          </Button>
        }
      />
    )
  } else {
    body = (
      <ul aria-label={t('list.label')} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((service) => (
          <ServiceCard
            key={service.id}
            service={service}
            onOpen={openService}
            onArchive={archiveService}
            onRestore={(item) => {
              restoreService(item, true)
            }}
          />
        ))}
      </ul>
    )
  }

  return (
    <>
      <PageHeader
        title={t('title')}
        className="bg-background/95 data-[compact]:border-transparent"
        actions={
          <Button
            variant="ghost"
            size="icon"
            className="text-link"
            aria-label={t('newService')}
            title={t('newService')}
            onClick={openNew}
          >
            <Plus className="size-6" aria-hidden="true" />
          </Button>
        }
      />
      <div className="sticky top-[calc(var(--app-banner-height,0px)+3.5rem+env(safe-area-inset-top))] z-20 -mt-2 border-b bg-background/85 pt-1 pb-3 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto max-w-[1200px] px-4 lg:px-8">
          <div className="relative lg:max-w-md">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-[1.125rem] -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={searchRef}
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query) {
                  event.preventDefault()
                  setQuery('')
                }
              }}
              placeholder={t('list.searchPlaceholder')}
              aria-label={t('list.searchLabel')}
              className="pr-11 pl-10 [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  searchRef.current?.focus()
                }}
                aria-label={t('list.clearSearch')}
                className="absolute top-1/2 right-0.5 grid size-10 -translate-y-1/2 place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <XCircle className="size-[1.125rem]" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-[1200px] px-4 pt-4 pb-6 lg:px-8">
        <section aria-label={t('list.showArchived')} className="mb-6 space-y-2 lg:max-w-xl">
          <div className="rounded-2xl border bg-card shadow-card">
            <SwitchRow
              label={t('list.showArchived')}
              checked={showArchived}
              onCheckedChange={setShowArchived}
            />
          </div>
          <p className="px-1 text-sm leading-snug text-muted-foreground">{t('list.footer')}</p>
        </section>
        {body}
        {services.isSuccess && visible.length > 0 && (
          <p
            role="status"
            aria-live="polite"
            className="tabular px-1 pt-4 text-xs text-muted-foreground"
          >
            {t('list.count', { n: visible.length })}
          </p>
        )}
      </div>
      <ServiceEditor onArchive={archiveService} />
    </>
  )
}
