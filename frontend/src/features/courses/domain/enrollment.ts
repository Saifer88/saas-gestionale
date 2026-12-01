/**
 * Who can join a course and with which package. Swift `CourseEditor.eligibleClients` (active
 * clients with an active TIME package) adapted to the backend: the package must be of the
 * course service and valid today; LESSONS packages with residual lessons are accepted too,
 * listed after the TIME ones (the TIME one is preselected, Swift).
 */
import type { ClientSummary, LessonPackage, Uuid } from '@/api/types'
import { compatiblePackages, isExhausted, isExpiredAt } from '@/features/packages/domain/status'
import { startOfDayLocal } from '@/lib/dates'

/** Today at midnight: a package whose last usable day is today is still valid. */
export function enrollmentDay(now: Date = new Date()): Date {
  return startOfDayLocal(now)
}

/** Packages a client may enroll with: compatible with the course service today, TIME first. */
export function enrollmentPackages(
  packages: readonly LessonPackage[],
  clientId: Uuid | null,
  serviceId: Uuid | null,
  now: Date = new Date(),
): LessonPackage[] {
  const compatible = compatiblePackages({ packages, clientId, serviceId, at: enrollmentDay(now) })
  // Stable: oldest purchase first inside each kind.
  return [
    ...compatible.filter((pkg) => pkg.kind === 'TIME'),
    ...compatible.filter((pkg) => pkg.kind !== 'TIME'),
  ]
}

interface EligibleInput {
  clients: readonly ClientSummary[]
  packages: readonly LessonPackage[]
  /** `null` (course without service) → nobody. */
  serviceId: Uuid | null
  /** Clients already actively enrolled (the backend answers 409). */
  enrolledClientIds?: readonly Uuid[]
  now?: Date
}

/** Active clients, not enrolled yet, with at least one package for the course today. */
export function eligibleClients({
  clients,
  packages,
  serviceId,
  enrolledClientIds = [],
  now = new Date(),
}: EligibleInput): ClientSummary[] {
  if (!serviceId) return []
  const enrolled = new Set(enrolledClientIds)
  return clients.filter(
    (client) =>
      !client.archived &&
      !enrolled.has(client.id) &&
      enrollmentPackages(packages, client.id, serviceId, now).length > 0,
  )
}

export type EnrollmentWarning = 'expired' | 'exhausted' | 'missing'

/** Why an enrollment will not reach the next lessons: package expired, exhausted or gone. */
export function enrollmentWarning(
  pkg: LessonPackage | undefined,
  now: Date = new Date(),
): EnrollmentWarning | null {
  if (!pkg) return 'missing'
  if (isExpiredAt(pkg, enrollmentDay(now))) return 'expired'
  if (isExhausted(pkg)) return 'exhausted'
  return null
}
