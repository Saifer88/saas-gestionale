import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  archiveService,
  createService,
  listServices,
  restoreService,
  serviceKeys,
  updateService,
} from '@/api/services'
import type { TrainingService } from '@/api/types'
import { buildServiceDraft, type ServiceFormValues } from './domain/draft'

/**
 * Every service with every rate (`includeArchived=true`): the list filters client-side, so the
 * "Mostra anche i servizi archiviati" switch is instant. Same cache entry as the client editor.
 */
const listKey = serviceKeys.list(true)

export function useServices() {
  return useQuery({
    queryKey: listKey,
    queryFn: ({ signal }) => listServices(true, signal),
  })
}

interface SaveInput {
  original: TrainingService | undefined
  values: ServiceFormValues
  cents: Record<string, number>
}

/** One atomic request: `POST` (new) or `PUT` (existing) with the rates; returns the saved service. */
async function runSave({ original, values, cents }: SaveInput): Promise<TrainingService> {
  const draft = buildServiceDraft(original, values, cents)
  return original ? updateService(original.id, draft) : createService(draft)
}

async function refresh(queryClient: QueryClient) {
  await queryClient.invalidateQueries({ queryKey: serviceKeys.all })
}

/** Saves a service and its rates in one request; refreshes every services query. */
export function useSaveService() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: runSave,
    onSettled: () => refresh(queryClient),
  })
}

/** Sets `archived` in the cached list at once (optimistic), rolled back on failure. */
function useArchivedFlag(archived: boolean) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (service: TrainingService) =>
      archived ? archiveService(service.id) : restoreService(service.id),
    onMutate: async (service) => {
      await queryClient.cancelQueries({ queryKey: listKey })
      const previous = queryClient.getQueryData<TrainingService[]>(listKey)
      queryClient.setQueryData<TrainingService[]>(listKey, (list) =>
        list?.map((item) => (item.id === service.id ? { ...item, archived } : item)),
      )
      return { previous }
    },
    onError: (_error, _service, context) => {
      if (context?.previous) queryClient.setQueryData(listKey, context.previous)
    },
    onSettled: () => refresh(queryClient),
  })
}

/** `DELETE /api/services/{id}` (archive). */
export function useArchiveService() {
  return useArchivedFlag(true)
}

/** `POST /api/services/{id}/restore`. */
export function useRestoreService() {
  return useArchivedFlag(false)
}
