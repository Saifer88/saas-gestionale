import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  addServiceRate,
  archiveService,
  archiveServiceRate,
  createService,
  listServices,
  restoreService,
  restoreServiceRate,
  serviceKeys,
  updateService,
  updateServiceRate,
} from '@/api/services'
import type { TrainingService, Uuid } from '@/api/types'
import { planSave, type ServiceFormValues } from './domain/draft'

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

/**
 * What a save already created on the server. The backend has no atomic "service + rates"
 * endpoint (GAP), so a save is several requests; when one fails, the retry reuses this to
 * update instead of creating duplicates.
 */
export interface SaveProgress {
  serviceId: Uuid | null
  /** Rate form key → id of the rate created for it. */
  createdRates: Record<string, Uuid>
  /** Requests that succeeded so far (> 0 after a failure = partially saved). */
  completed: number
}

export function emptyProgress(): SaveProgress {
  return { serviceId: null, createdRates: {}, completed: 0 }
}

interface SaveInput {
  original: TrainingService | undefined
  values: ServiceFormValues
  cents: Record<string, number>
  progress: SaveProgress
}

/** Runs {@link planSave} request by request; returns the service id. */
async function runSave({ original, values, cents, progress }: SaveInput): Promise<Uuid> {
  let serviceId = original?.id ?? progress.serviceId
  const requireId = () => {
    if (!serviceId) throw new Error('service not created')
    return serviceId
  }
  for (const operation of planSave(original, values, cents)) {
    switch (operation.kind) {
      case 'createService':
        if (serviceId) {
          await updateService(serviceId, operation.draft)
        } else {
          serviceId = (await createService(operation.draft)).id
          progress.serviceId = serviceId
        }
        break
      case 'updateService':
        await updateService(requireId(), operation.draft)
        break
      case 'restoreRate':
        await restoreServiceRate(requireId(), operation.rateId)
        break
      case 'updateRate':
        await updateServiceRate(requireId(), operation.rateId, operation.draft)
        break
      case 'createRate': {
        const created = progress.createdRates[operation.key]
        if (created) {
          await updateServiceRate(requireId(), created, operation.draft)
        } else {
          const rate = await addServiceRate(requireId(), operation.draft)
          progress.createdRates[operation.key] = rate.id
        }
        break
      }
      case 'archiveRate':
        await archiveServiceRate(requireId(), operation.rateId)
        break
    }
    progress.completed += 1
  }
  // Rates created by a failed attempt and removed from the form before the retry.
  const kept = new Set(values.rates.map((rate) => rate.key))
  for (const [rateKey, rateId] of Object.entries(progress.createdRates)) {
    if (kept.has(rateKey)) continue
    await archiveServiceRate(requireId(), rateId)
    progress.completed += 1
    progress.createdRates = Object.fromEntries(
      Object.entries(progress.createdRates).filter(([k]) => k !== rateKey),
    )
  }
  return requireId()
}

async function refresh(queryClient: QueryClient) {
  await queryClient.invalidateQueries({ queryKey: serviceKeys.all })
}

/** Saves a service and its rates; refreshes every services query (also after a partial save). */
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
