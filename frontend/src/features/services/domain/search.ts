/** Servizi list filter (Swift `ServicesView.visibleServices`). */
import type { TrainingService } from '@/api/types'
import { key } from '@/lib/text'

/**
 * Swift: `(showInactive || isActive) && (search.isEmpty || name.localizedStandardContains(search))`.
 * `localizedStandardContains` is case- and diacritic-insensitive: {@link key} on both sides.
 */
export function matchesService(
  service: TrainingService,
  query: string,
  showArchived: boolean,
): boolean {
  // The import-only service is a technical placeholder for imported packages: never listed.
  if (service.importedPackagesOnly || (service.archived && !showArchived)) return false
  const needle = key(query)
  return !needle || key(service.name).includes(needle)
}

/** Name order (Swift `@Query(sort: \TrainingService.name)`), accent-insensitive. */
export function byServiceName(a: TrainingService, b: TrainingService): number {
  return key(a.name).localeCompare(key(b.name), 'it')
}
