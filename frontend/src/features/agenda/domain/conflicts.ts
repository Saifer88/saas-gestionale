/**
 * Overlap warnings, ports of Swift `AgendaSnapshot.conflicts` (calendar badge) and
 * `BusinessDates.conflicts(for:)` (session detail). Only PLANNED and COMPLETED sessions count;
 * intervals are half-open, so back-to-back sessions do not conflict.
 */
import type { SessionStatus, Uuid } from '@/api/types'

export interface ConflictCandidate {
  id: Uuid
  start: string
  end: string
  status: SessionStatus | null
}

const counts = (status: SessionStatus | null) => status === 'PLANNED' || status === 'COMPLETED'

/** Ids of the PLANNED/COMPLETED sessions overlapping at least one other (Swift sweep). */
export function conflictIds(sessions: readonly ConflictCandidate[]): Set<Uuid> {
  const active = sessions
    .filter((s) => counts(s.status))
    .slice()
    .sort((a, b) => a.start.localeCompare(b.start))
  const result = new Set<Uuid>()
  active.forEach((session, index) => {
    for (let next = index + 1; next < active.length; next += 1) {
      const other = active[next]
      if (!other || other.start >= session.end) break
      if (other.id !== session.id) {
        result.add(session.id)
        result.add(other.id)
      }
    }
  })
  return result
}

/**
 * What overlaps `session` (Swift `BusinessDates.conflicts(for:)`): other PLANNED/COMPLETED
 * sessions and unavailability blocks. Nothing for a session that is not PLANNED/COMPLETED.
 */
export function overlapsOf<S extends ConflictCandidate, B extends { start: string; end: string }>(
  session: ConflictCandidate,
  sessions: readonly S[],
  blocks: readonly B[],
): { sessions: S[]; blocks: B[] } {
  if (!counts(session.status)) return { sessions: [], blocks: [] }
  const overlaps = (other: { start: string; end: string }) =>
    other.start < session.end && other.end > session.start
  return {
    sessions: sessions.filter(
      (other) => other.id !== session.id && counts(other.status) && overlaps(other),
    ),
    blocks: blocks.filter(overlaps),
  }
}
