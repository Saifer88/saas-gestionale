import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/api/http'
import type { AgendaPreferences } from '@/api/types'

const key = ['agenda', 'preferences'] as const

export function useAgendaPreferences() {
  return useQuery({
    queryKey: key,
    queryFn: ({ signal }) => apiFetch<AgendaPreferences>('/agenda/preferences', { signal }),
  })
}

export function useUpdateAgendaPreferences() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (showWeekends: boolean) =>
      apiFetch<AgendaPreferences>('/agenda/preferences', {
        method: 'PUT',
        body: { showWeekends } satisfies AgendaPreferences,
      }),
    onSuccess: (preferences) => queryClient.setQueryData(key, preferences),
  })
}
