/**
 * "Pacchetto insufficiente": open bookings (planned or provisional) paid with a package that
 * cannot cover them. Bookings use the remaining lessons in date order, so the latest ones of a
 * used-up package are flagged; a booking after the package expiry is flagged too.
 */
import type { LessonPackage, LocalDate, SessionDetail, Uuid } from '@/api/types'
import { isExpiredAt } from '@/features/packages/domain/status'

export type PackageAlertReason = 'exhausted' | 'expired'

export interface PackageAlert {
  session: Pick<SessionDetail, 'id' | 'startDate' | 'serviceId' | 'courseId'>
  clientId: Uuid
  pkg: LessonPackage
  reason: PackageAlertReason
}

const open = (session: SessionDetail) =>
  session.status === 'PLANNED' || session.status === 'PROVISIONAL'

export function packageAlerts(
  sessions: readonly SessionDetail[],
  packages: readonly LessonPackage[],
): PackageAlert[] {
  const byId = new Map(packages.map((pkg) => [pkg.id, pkg]))
  const bookings = new Map<Uuid, { session: SessionDetail; clientId: Uuid }[]>()
  for (const session of sessions) {
    if (!open(session)) continue
    for (const participant of session.participants) {
      if (!participant.packageId || !byId.has(participant.packageId)) continue
      const list = bookings.get(participant.packageId) ?? []
      if (!list.some((item) => item.session.id === session.id)) {
        list.push({ session, clientId: participant.clientId })
      }
      bookings.set(participant.packageId, list)
    }
  }
  const result: PackageAlert[] = []
  for (const [packageId, list] of bookings) {
    const pkg = byId.get(packageId)
    if (!pkg) continue
    let left = pkg.kind === 'LESSONS' ? pkg.capacity - pkg.usedCredits : Number.POSITIVE_INFINITY
    for (const { session, clientId } of list.toSorted((a, b) =>
      a.session.startDate.localeCompare(b.session.startDate),
    )) {
      if (isExpiredAt(pkg, session.startDate)) {
        result.push({ session, clientId, pkg, reason: 'expired' })
      } else if (left <= 0) {
        result.push({ session, clientId, pkg, reason: 'exhausted' })
      } else {
        left -= 1
      }
    }
  }
  return result.sort((a, b) => a.session.startDate.localeCompare(b.session.startDate))
}

export interface PackageAlertGroup {
  pkg: LessonPackage
  clientId: Uuid
  alerts: PackageAlert[]
}

/** Alerts from `day` on, one group per package (by first flagged booking). */
export function upcomingPackageGroups(
  alerts: readonly PackageAlert[],
  day: LocalDate,
): PackageAlertGroup[] {
  const groups = new Map<Uuid, PackageAlertGroup>()
  for (const alert of alerts) {
    if (alert.session.startDate.slice(0, 10) < day) continue
    const group = groups.get(alert.pkg.id) ?? { pkg: alert.pkg, clientId: alert.clientId, alerts: [] }
    group.alerts.push(alert)
    groups.set(alert.pkg.id, group)
  }
  return [...groups.values()]
}

export function packageAlertsBySession(alerts: readonly PackageAlert[]): Map<Uuid, PackageAlert[]> {
  const result = new Map<Uuid, PackageAlert[]>()
  for (const alert of alerts) {
    result.set(alert.session.id, [...(result.get(alert.session.id) ?? []), alert])
  }
  return result
}
