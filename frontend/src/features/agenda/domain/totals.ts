/**
 * Period totals, port of Swift `AgendaContent.accountingTotals` / `scheduledMinutes`, with the
 * backend model: the Bianco/Nero flag lives on each participant (Swift: on the session).
 *
 * - visible sessions except CANCELLED/NO_SHOW: every participant without a package
 *   (covered lessons are accounted for at package purchase), split by the participant `black`;
 * - packages purchased in the period, split by their `black`.
 */
import type { CalendarSlot, LessonPackage } from '@/api/types'
import type { DayRange } from './period'
import { toLocalDate } from '@/lib/dates'

export interface AccountingTotals {
  white: number
  black: number
  total: number
}

export function accountingTotals(
  sessions: readonly CalendarSlot[],
  packages: readonly LessonPackage[],
  range: DayRange,
): AccountingTotals {
  let white = 0
  let black = 0
  const add = (cents: number, isBlack: boolean) => {
    if (isBlack) black += cents
    else white += cents
  }
  for (const session of sessions) {
    if (session.type !== 'SESSION') continue
    if (session.status === 'CANCELLED' || session.status === 'NO_SHOW') continue
    for (const participant of session.participants ?? []) {
      if (participant.packageId === null) add(participant.priceCents, participant.black)
    }
  }
  const from = `${toLocalDate(range.start)}T00:00:00`
  const to = `${toLocalDate(range.end)}T00:00:00`
  for (const pkg of packages) {
    if (pkg.purchasedOn >= from && pkg.purchasedOn < to) add(pkg.priceCents, pkg.black)
  }
  return { white, black, total: white + black }
}

/**
 * False when a session that counts towards the totals carries no `participants` (the real
 * backend does not send them yet, see BACKEND_GAPS): the amounts would then be only the package
 * purchases, so the UI must not present them as the period total.
 */
export function totalsAreComplete(sessions: readonly CalendarSlot[]): boolean {
  return sessions.every(
    (s) =>
      s.type !== 'SESSION' ||
      s.status === 'CANCELLED' ||
      s.status === 'NO_SHOW' ||
      s.participants !== undefined,
  )
}

/** Swift `scheduledMinutes`: minutes of the visible PLANNED and COMPLETED sessions. */
export function scheduledMinutes(sessions: readonly CalendarSlot[]): number {
  return sessions
    .filter((s) => s.type === 'SESSION' && (s.status === 'PLANNED' || s.status === 'COMPLETED'))
    .reduce((sum, s) => sum + slotMinutes(s), 0)
}

/** Duration of a slot in minutes (wall clock). */
export function slotMinutes(slot: Pick<CalendarSlot, 'start' | 'end'>): number {
  const start = Date.parse(`${slot.start}Z`)
  const end = Date.parse(`${slot.end}Z`)
  return Number.isNaN(start) || Number.isNaN(end) ? 0 : Math.max(0, (end - start) / 60_000)
}

/** Rounded share of Bianco on the total (0 when the total is 0), Swift `percentageBar`. */
export function whitePercent(totals: AccountingTotals): number {
  return totals.total > 0 ? Math.round((totals.white / totals.total) * 100) : 0
}
