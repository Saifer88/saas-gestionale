import { apiFetch } from './http'
import type { LocalDate, Overview } from './types'

export const overviewKeys = {
  all: ['overview'] as const,
  day: (reference: LocalDate) => [...overviewKeys.all, reference] as const,
}

/**
 * `GET /api/overview?reference=` — counters, today's and tomorrow's appointments and the
 * amounts to collect. `reference` is the client's local day (the week is Monday–Sunday).
 */
export function getOverview(reference: LocalDate, signal?: AbortSignal): Promise<Overview> {
  return apiFetch<Overview>('/overview', { query: { reference }, signal })
}
