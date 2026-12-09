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
    // PUT replaces the preferences: unchanged fields are sent with their current value.
    mutationFn: (change: Partial<AgendaPreferences>) => {
      const current = queryClient.getQueryData<Partial<AgendaPreferences>>(key)
      return apiFetch<AgendaPreferences>('/agenda/preferences', {
        method: 'PUT',
        body: { showWeekends: false, ...current, ...change },
      })
    },
    onSuccess: (preferences) => queryClient.setQueryData(key, preferences),
  })
}
