import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { invalidateBusinessData } from '@/api/invalidate'
import { getOverviewFigures, getOverviewUnpaid, overviewKeys } from '@/api/overview'
import { listUnpaidLessons, paymentKeys, settleLessons } from '@/api/payments'
import type { LocalDate, Uuid } from '@/api/types'

/**
 * `GET /api/overview?reference=<today>&anchor=<day of the selected month>`: refreshed with the
 * other business data on writes. The previous month stays on screen while the next one loads.
 */
export function useOverview(reference: LocalDate, anchor: LocalDate) {
  return useQuery({
    queryKey: overviewKeys.day(reference, anchor),
    queryFn: ({ signal }) => getOverviewFigures(reference, anchor, signal),
    placeholderData: (previous) => previous,
  })
}

export function useOverviewUnpaid() {
  return useQuery({
    queryKey: overviewKeys.unpaid,
    queryFn: ({ signal }) => getOverviewUnpaid(signal),
  })
}

/** `GET /api/payments/clients/{id}/unpaid` for the "Salda" sheet (only while it is open). */
export function useUnpaidLessons(clientId: Uuid | null) {
  return useQuery({
    queryKey: paymentKeys.unpaid(clientId ?? ''),
    queryFn: ({ signal }) => listUnpaidLessons(clientId ?? '', signal),
    enabled: clientId !== null,
    // Always the current list: the sheet is the confirmation of what will be settled.
    staleTime: 0,
    gcTime: 0,
  })
}

/** `POST /api/payments/clients/{id}/settle`, then refreshes every derived figure. */
export function useSettleLessons() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ clientId, participantIds }: { clientId: Uuid; participantIds: Uuid[] }) =>
      settleLessons(clientId, participantIds),
    onSuccess: () => invalidateBusinessData(queryClient),
  })
}

/** The current time, updated every minute (Swift `TimelineView(.periodic(by: 60))`). */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date())
    }, intervalMs)
    return () => {
      window.clearInterval(timer)
    }
  }, [intervalMs])
  return now
}
