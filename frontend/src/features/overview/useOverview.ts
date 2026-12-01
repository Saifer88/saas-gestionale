import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { getOverview, overviewKeys } from '@/api/overview'
import type { LocalDate } from '@/api/types'

/** `GET /api/overview?reference=<today>`: refreshed with the other business data on writes. */
export function useOverview(reference: LocalDate) {
  return useQuery({
    queryKey: overviewKeys.day(reference),
    queryFn: ({ signal }) => getOverview(reference, signal),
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
