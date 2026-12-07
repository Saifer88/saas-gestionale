import { apiFetch } from './http'
import type { LocalDate, Overview, UnpaidByClient } from './types'

export const overviewKeys = {
  all: ['overview'] as const,
  unpaid: ['overview', 'unpaid'] as const,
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

export type OverviewFigures = Omit<Overview, 'unpaidByClient'>

export function getOverviewFigures(
  reference: LocalDate,
  anchor: LocalDate,
  signal?: AbortSignal,
): Promise<OverviewFigures> {
  return apiFetch<OverviewFigures>('/overview', {
    query: { reference, anchor, includeUnpaid: false },
    signal,
  })
}

export function getOverviewUnpaid(signal?: AbortSignal): Promise<UnpaidByClient[]> {
  return apiFetch<UnpaidByClient[]>('/overview/unpaid', { signal })
}
