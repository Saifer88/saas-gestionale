/** Shared presentation helpers of Agenda slots (cards, grid blocks, month cells). */
import { useTranslation } from 'react-i18next'
import type { CalendarSlot } from '@/api/types'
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
  // Light tint + strong status-coloured outline and left bar: the card edges reach 3:1 against
  // the (near-white) agenda background, while secondary text inside stays AA.
  switch (slot.status) {
    case 'COMPLETED':
      return 'border-success/80 border-l-4 border-l-success bg-[color-mix(in_srgb,var(--success)_11%,var(--card))]'
    case 'PROVISIONAL':
      return 'border-dashed border-warning/80 border-l-4 border-l-warning bg-[color-mix(in_srgb,var(--warning)_11%,var(--card))]'
    case 'NO_SHOW':
      return 'border-dashed border-muted-foreground/70 border-l-4 border-l-muted-foreground bg-muted'
    default:
      return slot.courseId
        ? 'border-info-soft/80 border-l-4 border-l-info-soft bg-[color-mix(in_srgb,var(--info-soft)_9%,var(--card))]'
        : 'border-primary/80 border-l-4 border-l-primary bg-[color-mix(in_srgb,var(--primary)_11%,var(--card))]'
  }
}

/** Title of a session: course name for occurrences, else the service. */
export function slotTitle(slot: CalendarSlot, lookups: AgendaLookups): string {
  return lookups.courseName(slot.courseId) || lookups.agendaServiceName(slot.serviceId)
}
