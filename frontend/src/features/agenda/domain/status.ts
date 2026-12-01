/**
 * Session statuses: labels and the transition table of the backend
 * (`SessionService.checkTransition`): same → same always; PROVISIONAL ↔ PLANNED;
 * PROVISIONAL/PLANNED → COMPLETED/CANCELLED/NO_SHOW; COMPLETED/CANCELLED/NO_SHOW → PLANNED.
 */
import i18n from 'i18next'
import type { SessionStatus } from '@/api/types'

export const SESSION_STATUSES = [
  'PROVISIONAL',
  'PLANNED',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
] as const satisfies readonly SessionStatus[]

/** Statuses offered by the Agenda filter (cancelled sessions are not in the calendar). */
export const AGENDA_FILTER_STATUSES = SESSION_STATUSES.filter((status) => status !== 'CANCELLED')

/**
 * Closed sessions: the editor would send PROVISIONAL/PLANNED, which the backend rejects
 * (CANCELLED/NO_SHOW → PROVISIONAL) or silently reopens. They are changed only through
 * "Riporta a programmata" (COMPLETED/CANCELLED/NO_SHOW → PLANNED).
 */
export const EDIT_LOCKED = new Set<SessionStatus>(['COMPLETED', 'CANCELLED', 'NO_SHOW'])

export function isSessionStatus(value: unknown): value is SessionStatus {
  return typeof value === 'string' && (SESSION_STATUSES as readonly string[]).includes(value)
}

/** "Provvisorio" / "Programmata" / "Completata" / "Annullata" / "Assenza". */
export function sessionStatusLabel(status: SessionStatus): string {
  return i18n.t(`common:sessionStatus.${status}`)
}

/** Mirrors `SessionService.checkTransition`. */
export function canTransition(from: SessionStatus, to: SessionStatus): boolean {
  if (from === to) return true
  switch (from) {
    case 'PROVISIONAL':
    case 'PLANNED':
      return true
    case 'COMPLETED':
    case 'CANCELLED':
    case 'NO_SHOW':
      return to === 'PLANNED'
  }
}

/** The statuses reachable from `from` (excluding itself), in {@link SESSION_STATUSES} order. */
export function allowedTransitions(from: SessionStatus): SessionStatus[] {
  return SESSION_STATUSES.filter((to) => to !== from && canTransition(from, to))
}

/** Backend message of a rejected transition: "Transizione di stato non consentita: A → B.". */
export function transitionError(from: SessionStatus, to: SessionStatus): string {
  return `Transizione di stato non consentita: ${from} → ${to}.`
}

/** Only PLANNED or PROVISIONAL sessions can be moved (`SessionService.reschedule`). */
export function canReschedule(status: SessionStatus): boolean {
  return status === 'PLANNED' || status === 'PROVISIONAL'
}
