import {
  AlertTriangle,
  Building2,
  Plus,
  Search,
  SearchX,
  Upload,
  UserRound,
  XCircle,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { adminKeys, canImportAdminStudio, getAdminStudioHttpImportAllowed } from '@/api/admin'
import type { AdminAccount, AdminStatusFilter, AdminStudio } from '@/api/types'
import { sessionAccountId } from '@/auth/session'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { EmptyState } from '@/components/app/EmptyState'
import { ListSkeleton } from '@/components/app/ListSkeleton'
import { PageHeader } from '@/components/app/PageHeader'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { AccountEditor, ACCOUNT_PARAM } from './AccountEditor'
import { AccountRow, ACCOUNT_COLUMNS } from './AccountRow'
import { filterAccounts, filterStudios } from './domain/filter'
import { adminErrorMessage } from './errors'
import { StudioEditor, STUDIO_PARAM } from './StudioEditor'
import { StudioImport } from './StudioImport'
import { StudioRow, STUDIO_COLUMNS } from './StudioRow'
import { TemporaryPasswordDialog, type TemporaryPasswordInfo } from './TemporaryPasswordDialog'
import {
  useAdminAccounts,
  useAdminStudios,
  useDeactivateAccount,
  useDeactivateStudio,
  useReactivateAccount,
  useReactivateStudio,
  useResetPassword,
} from './useAdmin'

type Tab = 'accounts' | 'studios'

/** `?scheda=studi` (default: utenti) and `?stato=` survive reload and back. */
const TAB_PARAM = 'scheda'
const STATUS_PARAM = 'stato'
const TAB_VALUES: Record<Tab, string> = { accounts: 'utenti', studios: 'studi' }
const STATUS_VALUES: readonly AdminStatusFilter[] = ['active', 'inactive', 'all']
const DEFAULT_STATUS: Record<Tab, AdminStatusFilter> = { accounts: 'all', studios: 'active' }
const UNDO_MS = 6000

type Pending =
  | { kind: 'deactivateAccount'; account: AdminAccount }
  | { kind: 'resetPassword'; account: AdminAccount }
  | { kind: 'deactivateStudio'; studio: AdminStudio }

/**
 * "Utenti e studi" (admin only): accounts and studios of the whole platform, with search, a
 * status filter, create/edit sheets, deactivate (with confirmation) / reactivate, and the
 * password reset that hands over a one-time temporary password.
 */
export function AdminUsersPage() {
  const { t } = useTranslation(['admin', 'common'])
  const { session } = useAuth()
  const selfId = session ? sessionAccountId(session) : null
  const ownStudioId = session?.studioId ?? null

  const accounts = useAdminAccounts()
  const studios = useAdminStudios()
  const accountSheet = useSearchParamSheet(ACCOUNT_PARAM)
  const studioSheet = useSearchParamSheet(STUDIO_PARAM)
  const deactivateAccount = useDeactivateAccount()
  const reactivateAccount = useReactivateAccount()
  const resetPassword = useResetPassword()
  const deactivateStudio = useDeactivateStudio()
  const reactivateStudio = useReactivateStudio()

  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get(TAB_PARAM) === TAB_VALUES.studios ? 'studios' : 'accounts'
  const statusParam = params.get(STATUS_PARAM)
  const status: AdminStatusFilter =
    STATUS_VALUES.find((value) => value === statusParam) ?? DEFAULT_STATUS[tab]

  const [query, setQuery] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [temporary, setTemporary] = useState<TemporaryPasswordInfo | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)

  const setTab = (next: Tab) => {
    setParams(
      (prev) => {
        const updated = new URLSearchParams(prev)
        if (next === 'accounts') updated.delete(TAB_PARAM)
        else updated.set(TAB_PARAM, TAB_VALUES[next])
        updated.delete(STATUS_PARAM)
        return updated
      },
      { replace: true },
    )
    setQuery('')
  }
  const setStatus = (next: AdminStatusFilter) => {
    setParams(
      (prev) => {
        const updated = new URLSearchParams(prev)
        if (next === DEFAULT_STATUS[tab]) updated.delete(STATUS_PARAM)
        else updated.set(STATUS_PARAM, next)
        return updated
      },
      { replace: true },
    )
  }

  const visibleAccounts = useMemo(
    () => filterAccounts(accounts.data ?? [], query, status),
    [accounts.data, query, status],
  )
  const visibleStudios = useMemo(
    () => filterStudios(studios.data ?? [], query, status),
    [studios.data, query, status],
  )

  const fail = (error: unknown) => {
    toast.error(adminErrorMessage(error, t))
  }

  const reactivateAccountNow = (account: AdminAccount, announce = true) => {
    reactivateAccount.mutateAsync(account).then(() => {
      if (announce) toast(t('reactivateAccount.done'), { description: account.displayName })
    }, fail)
  }
  const reactivateStudioNow = (studio: AdminStudio) => {
    reactivateStudio.mutateAsync(studio).then(() => {
      toast(t('reactivateStudio.done'), { description: studio.name })
    }, fail)
  }

  const confirmPending = () => {
    if (!pending) return
    const action = pending
    setPending(null)
    if (action.kind === 'deactivateAccount') {
      deactivateAccount.mutateAsync(action.account).then(() => {
        toast(t('deactivateAccount.done'), {
          description: action.account.displayName,
          duration: UNDO_MS,
          action: {
            label: t('deactivateAccount.undo'),
            onClick: () => {
              reactivateAccountNow(action.account, false)
            },
          },
        })
      }, fail)
    } else if (action.kind === 'resetPassword') {
      resetPassword.mutateAsync(action.account).then((result) => {
        setTemporary({
          kind: 'reset',
          displayName: action.account.displayName,
          email: action.account.email,
          password: result.temporaryPassword,
          expiresAt: result.temporaryPasswordExpiresAt,
        })
      }, fail)
    } else {
      deactivateStudio.mutateAsync(action.studio).then(() => {
        toast(t('deactivateStudio.done'), { description: action.studio.name })
      }, fail)
    }
  }

  const isAccounts = tab === 'accounts'
  const secureImport = canImportAdminStudio()
  const httpImport = useQuery({
    queryKey: [...adminKeys.studios(), 'http-import-allowed'],
    queryFn: ({ signal }) => getAdminStudioHttpImportAllowed(signal),
    enabled: !isAccounts && !secureImport && window.location.protocol === 'http:',
    retry: false,
  })
  const allowHttpImport = !secureImport && httpImport.data === true
  const showImport = !isAccounts && canImportAdminStudio(allowHttpImport)
  const source = isAccounts ? accounts : studios
  const visibleCount = isAccounts ? visibleAccounts.length : visibleStudios.length
  const openNew = () => {
    if (isAccounts) accountSheet.open('new')
    else studioSheet.open('new')
  }
  const newLabel = isAccounts ? t('new.account') : t('new.studio')

  let body: ReactNode
  if (source.isPending) {
    body = (
      <div className="overflow-hidden rounded-2xl border bg-card">
        <ListSkeleton rows={5} trailing />
      </div>
    )
  } else if (source.isError) {
    body = (
      <EmptyState
        icon={AlertTriangle}
        title={t('list.loadError')}
        description={t('errors.load')}
        action={
          <Button variant="outline" onClick={() => void source.refetch()}>
            {t('common:actions.retry')}
          </Button>
        }
      />
    )
  } else if (visibleCount === 0 && (query.trim() || status !== 'all')) {
    body = (
      <EmptyState
        icon={SearchX}
        title={t('list.noResultsTitle')}
        description={t('list.noResultsBody')}
      />
    )
  } else if (visibleCount === 0) {
    body = (
      <EmptyState
        icon={isAccounts ? UserRound : Building2}
        title={isAccounts ? t('list.emptyAccountsTitle') : t('list.emptyStudiosTitle')}
        description={isAccounts ? t('list.emptyAccountsBody') : t('list.emptyStudiosBody')}
        action={
          <Button onClick={openNew}>
            <Plus aria-hidden="true" />
            {newLabel}
          </Button>
        }
      />
    )
  } else if (isAccounts) {
    body = (
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div
          aria-hidden="true"
          className={`hidden gap-x-4 border-b bg-muted/50 px-4 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase lg:grid ${ACCOUNT_COLUMNS}`}
        >
          <span>{t('list.columns.name')}</span>
          <span>{t('list.columns.studio')}</span>
          <span>{t('list.columns.role')}</span>
          <span>{t('list.columns.state')}</span>
          <span />
        </div>
        <ul aria-label={t('list.accountsLabel')} className="divide-y">
          {visibleAccounts.map((account) => (
            <AccountRow
              key={account.id}
              account={account}
              isSelf={account.id === selfId}
              onEdit={(item) => {
                accountSheet.open(item.id)
              }}
              onResetPassword={(item) => {
                setPending({ kind: 'resetPassword', account: item })
              }}
              onDeactivate={(item) => {
                setPending({ kind: 'deactivateAccount', account: item })
              }}
              onReactivate={(item) => {
                reactivateAccountNow(item)
              }}
            />
          ))}
        </ul>
      </div>
    )
  } else {
    body = (
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <div
          aria-hidden="true"
          className={`hidden gap-x-4 border-b bg-muted/50 px-4 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase lg:grid ${STUDIO_COLUMNS}`}
        >
          <span>{t('list.columns.studio')}</span>
          <span>{t('list.columns.name')}</span>
          <span>{t('list.columns.state')}</span>
          <span />
        </div>
        <ul aria-label={t('list.studiosLabel')} className="divide-y">
          {visibleStudios.map((studio) => (
            <StudioRow
              key={studio.id}
              studio={studio}
              isOwn={studio.id === ownStudioId}
              onEdit={(item) => {
                studioSheet.open(item.id)
              }}
              onDeactivate={(item) => {
                setPending({ kind: 'deactivateStudio', studio: item })
              }}
              onReactivate={reactivateStudioNow}
            />
          ))}
        </ul>
      </div>
    )
  }

  let confirm: ReactNode = null
  if (pending?.kind === 'deactivateAccount') {
    confirm = (
      <ConfirmDialog
        open
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
        title={t('deactivateAccount.title', { name: pending.account.displayName })}
        description={t('deactivateAccount.body')}
        confirmLabel={t('deactivateAccount.confirm')}
        destructive
        onConfirm={confirmPending}
      />
    )
  } else if (pending?.kind === 'resetPassword') {
    confirm = (
      <ConfirmDialog
        open
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
        title={t('resetPassword.title', { name: pending.account.displayName })}
        description={t('resetPassword.body')}
        confirmLabel={t('resetPassword.confirm')}
        onConfirm={confirmPending}
      />
    )
  } else if (pending?.kind === 'deactivateStudio') {
    const count = pending.studio.activeAccountCount
    confirm = (
      <ConfirmDialog
        open
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
        title={t('deactivateStudio.title', { name: pending.studio.name })}
        description={
          count > 0 ? t('deactivateStudio.body', { count }) : t('deactivateStudio.bodyEmpty')
        }
        confirmLabel={t('deactivateStudio.confirm')}
        destructive
        onConfirm={confirmPending}
      />
    )
  }

  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <>
            {showImport && (
              <Button
                variant="ghost"
                size="icon"
                className="text-link"
                aria-label={t('studioImport.title')}
                title={t('studioImport.title')}
                onClick={() => setImportOpen(true)}
              >
                <Upload className="size-5" aria-hidden="true" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="text-link"
              aria-label={newLabel}
              title={newLabel}
              onClick={openNew}
            >
              <Plus className="size-6" aria-hidden="true" />
            </Button>
          </>
        }
      >
        <SegmentedControl
          aria-label={t('tabs.label')}
          className="lg:max-w-sm"
          value={tab}
          onValueChange={setTab}
          options={[
            { value: 'accounts', label: t('tabs.accounts') },
            { value: 'studios', label: t('tabs.studios') },
          ]}
        />
      </PageHeader>
      <div className="sticky top-[calc(var(--app-banner-height,0px)+3.5rem+env(safe-area-inset-top))] z-20 -mt-2 border-b bg-background/85 pt-1 pb-3 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-4 lg:flex-row lg:items-center lg:px-8">
          <div className="relative lg:w-96">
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
              placeholder={
                isAccounts
                  ? t('list.searchPlaceholderAccounts')
                  : t('list.searchPlaceholderStudios')
              }
              aria-label={isAccounts ? t('list.searchLabelAccounts') : t('list.searchLabelStudios')}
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
          <SegmentedControl
            size="sm"
            aria-label={t('status.label')}
            className="lg:max-w-sm"
            value={status}
            onValueChange={setStatus}
            options={[
              { value: 'active', label: t('status.active') },
              { value: 'inactive', label: t('status.inactive') },
              { value: 'all', label: t('status.all') },
            ]}
          />
        </div>
      </div>
      <div className="mx-auto max-w-[1200px] px-4 pt-4 pb-6 lg:px-8">
        {body}
        {source.isSuccess && visibleCount > 0 && (
          <p
            role="status"
            aria-live="polite"
            className="tabular px-1 pt-4 text-xs text-muted-foreground"
          >
            {isAccounts
              ? t('list.countAccounts', { count: visibleCount })
              : t('list.countStudios', { count: visibleCount })}
          </p>
        )}
      </div>
      <AccountEditor selfId={selfId} onTemporaryPassword={setTemporary} />
      <StudioEditor />
      {importOpen && showImport && (
        <StudioImport allowHttp={allowHttpImport} onClose={() => setImportOpen(false)} />
      )}
      {confirm}
      <TemporaryPasswordDialog
        info={temporary}
        onClose={() => {
          setTemporary(null)
        }}
      />
    </>
  )
}
