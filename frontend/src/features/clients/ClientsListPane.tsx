import { AlertTriangle, Plus, Search, SearchX, UserRoundPlus, XCircle } from 'lucide-react'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '@/components/app/EmptyState'
import { ListSkeleton } from '@/components/app/ListSkeleton'
import { PageHeader } from '@/components/app/PageHeader'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { key } from '@/lib/text'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { ClientRow } from './ClientRow'
import { matchesClient, type ClientFilter } from './domain/search'
import { useAllClients, useClientFilter, useFilterSearch } from './useClients'

interface ClientsListPaneProps {
  query: string
  onQueryChange: (query: string) => void
  /** Desktop split: the client open in the detail pane. */
  selectedId?: string
  className?: string
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  )
}

/** Clienti list: search, Attivi/Archiviati/Tutti, rows, counters and empty states. */
export function ClientsListPane({
  query,
  onQueryChange,
  selectedId,
  className,
}: ClientsListPaneProps) {
  const { t } = useTranslation(['clients', 'common'])
  const isDesktop = useIsDesktop()
  const clients = useAllClients()
  const { filter, setFilter } = useClientFilter()
  const filterSearch = useFilterSearch()
  const editor = useSearchParamSheet('editor')
  const searchRef = useRef<HTMLInputElement>(null)

  // Desktop: "/" focuses the search (not while typing elsewhere).
  useEffect(() => {
    if (!isDesktop) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      if (isTypingTarget(event.target) || document.querySelector('[role="dialog"]')) return
      event.preventDefault()
      searchRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isDesktop])

  const visible = useMemo(() => {
    const all = clients.data ?? []
    return all
      .filter((client) => matchesClient(client, query, filter))
      .sort(
        (a, b) =>
          key(a.lastName).localeCompare(key(b.lastName), 'it') ||
          key(a.firstName).localeCompare(key(b.firstName), 'it'),
      )
  }, [clients.data, query, filter])

  const filterOptions = [
    { value: 'active', label: t('list.filters.active') },
    { value: 'archived', label: t('list.filters.archived') },
    { value: 'all', label: t('list.filters.all') },
  ] as const satisfies readonly { value: ClientFilter; label: string }[]

  const openNew = () => {
    editor.open('new')
  }

  let body: ReactNode
  if (clients.isPending) {
    body = <ListSkeleton rows={8} className="lg:px-2" />
  } else if (clients.isError) {
    body = (
      <EmptyState
        icon={AlertTriangle}
        title={t('list.loadError')}
        description={t('common:errors.generic')}
        action={
          <Button variant="outline" onClick={() => void clients.refetch()}>
            {t('common:actions.retry')}
          </Button>
        }
      />
    )
  } else if (clients.data.length === 0) {
    body = (
      <EmptyState
        icon={UserRoundPlus}
        title={t('list.emptyTitle')}
        description={t('list.emptyBody')}
        action={
          <Button onClick={openNew}>
            <Plus aria-hidden="true" />
            {t('newClient')}
          </Button>
        }
      />
    )
  } else if (visible.length === 0) {
    body = (
      <EmptyState
        icon={SearchX}
        title={t('list.noResultsTitle')}
        description={t('list.noResultsBody')}
      />
    )
  } else {
    body = (
      <ul aria-label={t('title')} className="lg:space-y-0.5 lg:py-1">
        {visible.map((client) => (
          <ClientRow
            key={client.id}
            client={client}
            to={`/clienti/${client.id}${filterSearch}`}
            selected={client.id === selectedId}
            viewTransition={!isDesktop}
          />
        ))}
      </ul>
    )
  }

  return (
    <section aria-labelledby="clients-title" className={className}>
      <PageHeader
        title={t('title')}
        titleId="clients-title"
        className="bg-background/95 data-[compact]:border-transparent"
        actions={
          <Button
            variant="ghost"
            size="icon"
            className="text-link"
            aria-label={t('newClient')}
            onClick={openNew}
          >
            <Plus className="size-6" aria-hidden="true" />
          </Button>
        }
      />
      <div className="sticky top-[calc(var(--app-banner-height,0px)+3.5rem+env(safe-area-inset-top))] z-20 -mt-2 border-b bg-background/85 px-4 pt-1 pb-3 backdrop-blur-xl backdrop-saturate-150 lg:px-4">
        <div className="relative">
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
              onQueryChange(event.target.value)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                event.preventDefault()
                onQueryChange('')
              }
            }}
            placeholder={t('list.searchPlaceholder')}
            aria-label={t('list.searchLabel')}
            className="pr-11 pl-10 [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                onQueryChange('')
                searchRef.current?.focus()
              }}
              aria-label={t('list.clearSearch')}
              className="absolute top-1/2 right-0.5 grid size-10 -translate-y-1/2 place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <XCircle className="size-[1.125rem]" aria-hidden="true" />
            </button>
          ) : (
            isDesktop && (
              <kbd
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 right-3 grid h-6 min-w-6 -translate-y-1/2 place-items-center rounded-md border bg-muted px-1.5 font-sans text-xs text-muted-foreground"
              >
                /
              </kbd>
            )
          )}
        </div>
        <SegmentedControl
          className="mt-3"
          size="sm"
          value={filter}
          onValueChange={setFilter}
          options={filterOptions}
          aria-label={t('list.filterLabel')}
        />
      </div>
      <div className="pt-1">{body}</div>
      {clients.isSuccess && (
        <p
          role="status"
          aria-live="polite"
          className="tabular px-4 pt-3 pb-4 text-xs text-muted-foreground lg:px-5"
        >
          {t('list.count', { n: visible.length })}
        </p>
      )}
    </section>
  )
}
