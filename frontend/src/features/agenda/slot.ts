/** Shared presentation helpers of Agenda slots (cards, grid blocks, month cells). */
import { useTranslation } from 'react-i18next'
import type { CalendarSlot, SessionParticipant } from '@/api/types'
import type { AgendaLookups } from './useAgenda'

/** Hatched background of unavailability (Swift blocks, "Non disponibile"). */
export const HATCH =
  'bg-[repeating-linear-gradient(135deg,color-mix(in_srgb,var(--muted-foreground)_9%,transparent)_0_6px,transparent_6px_12px)]'

/** "Non disponibile · Visita medica" / "Non disponibile". */
export function useBlockLabel() {
  const { t } = useTranslation('agenda')
  return (slot: CalendarSlot) =>
    slot.reason ? t('block.unavailableReason', { reason: slot.reason }) : t('block.unavailable')
}

/** Status tint of a session (Swift `backgroundColorForStatus` + Assenza muted). */
export function statusTone(slot: CalendarSlot): string {
  switch (slot.status) {
    case 'COMPLETED':
      return 'border-success/35 bg-[color-mix(in_srgb,var(--success)_9%,var(--card))]'
    case 'PROVISIONAL':
      return 'border-warning/40 bg-[color-mix(in_srgb,var(--warning)_9%,var(--card))]'
    case 'NO_SHOW':
      return 'border-dashed border-border bg-muted'
    default:
      return slot.courseId
        ? 'border-info-soft/35 bg-[color-mix(in_srgb,var(--info-soft)_7%,var(--card))]'
        : 'border-border bg-card'
  }
}

/** Title of a session: course name for occurrences, else the service. */
export function slotTitle(slot: CalendarSlot, lookups: AgendaLookups): string {
  return lookups.courseName(slot.courseId) || lookups.serviceName(slot.serviceId)
}

/**
 * Accounting of the participants paying directly (no package): `null` when every participant
 * uses a package (Swift hides the dot), `true` when they are all Nero.
 */
export function directBlack(participants: readonly SessionParticipant[] | undefined) {
  const direct = (participants ?? []).filter((p) => p.packageId === null)
  if (direct.length === 0) return null
  return direct.every((p) => p.black)
}
