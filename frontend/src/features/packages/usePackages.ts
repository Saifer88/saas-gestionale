import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { agendaKeys, listSessions } from '@/api/agenda'
import { invalidateBusinessData } from '@/api/invalidate'
import {
  deletePackage,
  getPackage,
  listPackages,
  packageKeys,
  purchasePackage,
  updatePackage,
} from '@/api/packages'
import type { PackageKind, PackagePurchaseDraft, PackageUpdateDraft, Uuid } from '@/api/types'
import { fullName } from '@/features/clients/domain/search'
import { useAllClients } from '@/features/clients/useClients'
import { useServices } from '@/features/services/useServices'
import { PACKAGE_ISSUES, type PackageIssue } from './domain/summary'

/**
 * Every package of the studio (newest purchase first). The client filter and "Solo pacchetti
 * con lezioni disponibili" run client-side, so they are instant.
 */
export function usePackages(enabled = true) {
  return useQuery({
    queryKey: packageKeys.list(null),
    queryFn: ({ signal }) => listPackages(null, signal),
    enabled,
  })
}

export function usePackage(id: Uuid | undefined) {
  return useQuery({
    queryKey: packageKeys.detail(id ?? ''),
    queryFn: ({ signal }) => getPackage(id ?? '', signal),
    enabled: !!id,
  })
}

/** `GET /api/agenda/sessions?packageId=`: uses (completed) and bookings of a package. */
export function usePackageSessions(id: Uuid | undefined) {
  const filter = { packageId: id ?? '' }
  return useQuery({
    queryKey: agendaKeys.sessionList(filter),
    queryFn: ({ signal }) => listSessions(filter, signal),
    enabled: !!id,
  })
}

/**
 * Writes change derived data elsewhere (client balance and history, agenda labels): every
 * business query is refreshed. Not awaited, so the sheet closes at once.
 */
function useRefresh() {
  const queryClient = useQueryClient()
  return () => {
    void invalidateBusinessData(queryClient)
  }
}

/** `POST /api/packages` (purchase = income at the purchase date). */
export function usePurchasePackage() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (draft: PackagePurchaseDraft) => purchasePackage(draft),
    onSuccess: refresh,
  })
}

/** `PUT /api/packages/{id}`. */
export function useUpdatePackage() {
  const queryClient = useQueryClient()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, draft }: { id: Uuid; draft: PackageUpdateDraft }) =>
      updatePackage(id, draft),
    onSuccess: (pkg) => {
      queryClient.setQueryData(packageKeys.detail(pkg.id), pkg)
      refresh()
    },
  })
}

/** `DELETE /api/packages/{id}` (409 when used or referenced). */
export function useDeletePackage() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (id: Uuid) => deletePackage(id),
    onSuccess: refresh,
  })
}

/**
 * Client and service names for package rows/details (packages carry ids only: names are
 * derived, never copied). Archived services read "Posturale · archiviato".
 */
export function usePackageNames() {
  const { t } = useTranslation('packages')
  const clients = useAllClients()
  const services = useServices()
  const clientMap = useMemo(
    () => new Map((clients.data ?? []).map((client) => [client.id, client])),
    [clients.data],
  )
  const serviceMap = useMemo(
    () => new Map((services.data ?? []).map((service) => [service.id, service])),
    [services.data],
  )
  return {
    clients,
    services,
    client: (id: Uuid) => clientMap.get(id),
    clientName: (id: Uuid) => {
      const client = clientMap.get(id)
      return client ? fullName(client) : t('row.unknownClient')
    },
    serviceName: (id: Uuid) => {
      const service = serviceMap.get(id)
      if (!service) return t('row.unknownService')
      return service.archived ? t('row.archivedService', { name: service.name }) : service.name
    },
  }
}

/** Search param of the editor: `?pacchetto=new` (list) or `?pacchetto=edit` (detail). */
export const PACKAGE_PARAM = 'pacchetto'
/** Kind of a new package: `?tipo=lezioni|tempo`. */
export const KIND_PARAM = 'tipo'
/** List filter by client; also prefills the client of a new package. */
export const CLIENT_PARAM = 'cliente'
const AVAILABLE_PARAM = 'disponibili'
const ISSUE_PARAM = 'stato'
/** `?stato=` values, Italian like the other params. */
const ISSUE_VALUES: Record<PackageIssue, string> = {
  ending: 'ultime-lezioni',
  unpaid: 'da-pagare',
}
/** The single-choice filters of the Pacchetti list. */
export type PackageFilterMode = 'active' | 'all' | PackageIssue

const issueOf = (value: string | null): PackageIssue | null =>
  PACKAGE_ISSUES.find((issue) => ISSUE_VALUES[issue] === value) ?? null

export const kindSlugs: Record<PackageKind, string> = { LESSONS: 'lezioni', TIME: 'tempo' }

/** Opens the purchase editor for a kind (Swift menu "Pacchetto a lezioni" / "a tempo"). */
export function useOpenPackageEditor() {
  const [, setParams] = useSearchParams()
  return (kind: PackageKind) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set(PACKAGE_PARAM, 'new')
        next.set(KIND_PARAM, kindSlugs[kind])
        return next
      },
      // Same state as `useSearchParamSheet.open`, so closing pops this entry.
      { state: { sheet: PACKAGE_PARAM } },
    )
  }
}

/**
 * List filters in the URL: `?cliente=<id>` and "Attivi" (on by default; `?disponibili=0` shows
 * every package). They survive reload, back and the list → detail → list round trip. `cliente`
 * also prefills the purchase editor.
 */
export function usePackageFilters() {
  const [params, setParams] = useSearchParams()
  const clientId = params.get(CLIENT_PARAM)
  const onlyAvailable = params.get(AVAILABLE_PARAM) !== '0'
  const issue = issueOf(params.get(ISSUE_PARAM))
  const update = (change: (next: URLSearchParams) => void) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        change(next)
        return next
      },
      { replace: true },
    )
  }
  return {
    clientId,
    onlyAvailable,
    /** A summary filter ("Da pagare", …); while set, it replaces "Attivi"/"Tutti". */
    issue,
    /**
     * The list URL for one of the single-choice filters ("Attivi", "Tutti" or an issue), the
     * client filter kept. Links rather than setters, like the filters of Spese.
     */
    modeSearch: (mode: PackageFilterMode) => {
      const search = new URLSearchParams(params)
      search.delete(ISSUE_PARAM)
      search.delete(AVAILABLE_PARAM)
      if (mode === 'all') search.set(AVAILABLE_PARAM, '0')
      else if (mode !== 'active') search.set(ISSUE_PARAM, ISSUE_VALUES[mode])
      const text = search.toString()
      return text ? `?${text}` : ''
    },
    setClientId: (id: Uuid | null) => {
      update((next) => {
        if (id) next.set(CLIENT_PARAM, id)
        else next.delete(CLIENT_PARAM)
      })
    },
  }
}

/** `?cliente=…&disponibili=0&stato=…` to carry over to list/detail links. */
export function usePackageFilterSearch(): string {
  const [params] = useSearchParams()
  const carried = new URLSearchParams()
  for (const name of [CLIENT_PARAM, AVAILABLE_PARAM, ISSUE_PARAM]) {
    const value = params.get(name)
    if (value) carried.set(name, value)
  }
  const search = carried.toString()
  return search ? `?${search}` : ''
}
