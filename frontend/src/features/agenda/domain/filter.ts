/**
 * Agenda filters (Swift `makeSnapshot`): status picker ("Tutti gli stati") and the search
 * "Cliente o servizio" (case/diacritic-insensitive, on the client names, the service and the
 * course name). Unavailability blocks are context and always stay visible.
 */
import type { CalendarSlot, SessionStatus } from '@/api/types'
import { key } from '@/lib/text'

export interface SlotNames {
  clients: string[]
  service: string
  course: string
}

export function matchesSlot(
  slot: CalendarSlot,
  status: SessionStatus | null,
  query: string,
  names: SlotNames,
): boolean {
  if (slot.type !== 'SESSION') return true
  if (status !== null && slot.status !== status) return false
  const needle = key(query)
  if (!needle) return true
  return [...names.clients, names.service, names.course].some((text) => key(text).includes(needle))
}
