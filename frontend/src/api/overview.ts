import { apiFetch } from './http'
import type { LocalDate, Overview } from './types'

export const overviewKeys = {
  all: ['overview'] as const,
  day: (reference: LocalDate, anchor: LocalDate) =>
    [...overviewKeys.all, reference, anchor] as const,
}

/**
 * `GET /api/overview?reference=&anchor=` — figures of the Panoramica. `reference` is the
 * client's local day (forecast, net hourly, amounts to collect); `anchor` is a day of the
 * selected month (week/month/year figures), default `reference`.
 */
export function getOverview(
  reference: LocalDate,
  anchor: LocalDate = reference,
  signal?: AbortSignal,
): Promise<Overview> {
  return apiFetch<Overview>('/overview', { query: { reference, anchor }, signal })
}
