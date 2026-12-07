import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'
import {
  archiveClient,
  clientKeys,
  createClient,
  getClient,
  listClients,
  restoreClient,
  updateAnamnesis,
  updateClient,
} from '@/api/clients'
import { isApiRequestError } from '@/api/http'
import { overviewKeys } from '@/api/overview'
import { listServices, serviceKeys } from '@/api/services'
import type { ClientDetail, ClientDraftBody, ClientSummary, Uuid } from '@/api/types'
import {
  anamnesisDraft,
  AnamnesisRequestTooLargeError,
  exceedsAnamnesisRequestLimit,
  parseAnamnesis,
  type AnamnesisVersion,
} from './domain/anamnesis'
import type { ClientFilter } from './domain/search'

/**
 * The whole anagrafica (`status=all`): the Attivi/Archiviati/Tutti filter and the search run
 * client-side (Swift `ClientSearch`), so switching filter is instant and the duplicate check
 * sees archived clients too.
 */
export const allClientsQuery = {
  queryKey: clientKeys.list('all'),
  queryFn: ({ signal }: { signal: AbortSignal }) => listClients('all', signal),
}

export function useAllClients() {
  return useQuery(allClientsQuery)
}

export function fetchAllClients(queryClient: QueryClient): Promise<ClientSummary[]> {
  return queryClient.query(allClientsQuery)
}

export function useClient(id: Uuid | undefined) {
  return useQuery({
    queryKey: clientKeys.detail(id ?? ''),
    queryFn: ({ signal }) => getClient(id ?? '', signal),
    enabled: !!id,
  })
}

/** Services with rates, archived included (to resolve old preferences). */
export function useServices(enabled = true) {
  return useQuery({
    queryKey: serviceKeys.list(true),
    queryFn: ({ signal }) => listServices(true, signal),
    enabled,
  })
}

function storeDetail(queryClient: QueryClient, client: ClientDetail) {
  queryClient.setQueryData(clientKeys.detail(client.id), client)
  void queryClient.invalidateQueries({ queryKey: clientKeys.lists() })
}

/** `POST /api/clients` or `PUT /api/clients/{id}`; refreshes the list and stores the detail. */
export function useSaveClient() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ client, draft }: { client: ClientDetail | null; draft: ClientDraftBody }) => {
      if (!client) return createClient(draft)
      const { anamnesis: _anamnesis, ...profile } = draft
      return updateClient(client.id, profile, client.revision)
    },
    onSuccess: (client) => {
      storeDetail(queryClient, client)
      void queryClient.invalidateQueries({ queryKey: overviewKeys.unpaid })
    },
    onError: (error, { client }) => {
      if (client && isApiRequestError(error) && error.code === 'STALE_CLIENT') {
        void queryClient.invalidateQueries({ queryKey: clientKeys.detail(client.id) })
      }
    },
  })
}

/** Saves the snapshot the user edited, not any newer detail arriving in the cache. */
export function useSaveAnamnesis() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      client,
      update,
    }: {
      client: ClientDetail
      update: (versions: AnamnesisVersion[]) => AnamnesisVersion[]
    }) => {
      const original = parseAnamnesis(client.anamnesis)
      const draft = anamnesisDraft(client.revision, original, update(original))
      if (exceedsAnamnesisRequestLimit(draft)) throw new AnamnesisRequestTooLargeError()
      return updateAnamnesis(client.id, draft)
    },
    onSuccess: (client) => {
      storeDetail(queryClient, client)
    },
    onError: (error, { client }) => {
      if (isApiRequestError(error) && error.code === 'STALE_CLIENT') {
        void queryClient.invalidateQueries({ queryKey: clientKeys.detail(client.id) })
      }
    },
  })
}

/** Archive (`DELETE`, soft delete) or restore; nothing is physically deleted. */
export function useSetArchived() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, archived }: { id: Uuid; archived: boolean }) =>
      archived ? archiveClient(id) : restoreClient(id),
    onSuccess: async (_result, { id }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: clientKeys.detail(id) }),
        queryClient.invalidateQueries({ queryKey: clientKeys.lists() }),
      ])
    },
  })
}

const FILTER_PARAM = 'filtro'
const filterSlugs: Record<ClientFilter, string | null> = {
  active: null,
  archived: 'archiviati',
  all: 'tutti',
}

function filterFromSlug(slug: string | null): ClientFilter {
  if (slug === filterSlugs.archived) return 'archived'
  if (slug === filterSlugs.all) return 'all'
  return 'active'
}

/** The list filter, persisted in the URL (`?filtro=archiviati|tutti`, none = Attivi). */
export function useClientFilter() {
  const [params, setParams] = useSearchParams()
  const filter = filterFromSlug(params.get(FILTER_PARAM))
  const setFilter = (next: ClientFilter) => {
    setParams(
      (prev) => {
        const updated = new URLSearchParams(prev)
        const slug = filterSlugs[next]
        if (slug) updated.set(FILTER_PARAM, slug)
        else updated.delete(FILTER_PARAM)
        return updated
      },
      { replace: true },
    )
  }
  return { filter, setFilter }
}

/** `?filtro=…` to carry over to list/detail links, so the list keeps its filter. */
export function useFilterSearch(): string {
  const [params] = useSearchParams()
  const slug = params.get(FILTER_PARAM)
  return slug ? `?${new URLSearchParams({ [FILTER_PARAM]: slug }).toString()}` : ''
}
