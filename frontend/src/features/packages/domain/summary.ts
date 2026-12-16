import type { LessonPackage } from '@/api/types'
import { toLocalDate } from '@/lib/dates'
import { creditState, isAvailable } from './status'

/** What needs action on a package; also the Pacchetti list filter (`?stato=`). */
export const PACKAGE_ISSUES = ['ending', 'unpaid'] as const
export type PackageIssue = (typeof PACKAGE_ISSUES)[number]

export function isPackageIssue(value: unknown): value is PackageIssue {
  return typeof value === 'string' && (PACKAGE_ISSUES as readonly string[]).includes(value)
}

const bought = (pkg: LessonPackage, now: Date) => pkg.purchasedOn.slice(0, 10) <= toLocalDate(now)

/**
 * `ending`: usable LESSONS package on its last lessons or with the rest all booked (renew soon).
 * `unpaid`: bought and not paid, whatever its state (money is owed even when used up).
 */
export function hasIssue(pkg: LessonPackage, issue: PackageIssue, now: Date): boolean {
  if (!bought(pkg, now)) return false
  switch (issue) {
    case 'ending': {
      const state = creditState(pkg)
      return isAvailable(pkg, now) && (state === 'low' || state === 'booked')
    }
    case 'unpaid':
      return !pkg.paid
  }
}

export interface PackagesSummary {
  /** Usable packages (bought, not expired, lessons left for LESSONS ones). */
  active: number
  /** Lessons not yet completed across active LESSONS packages: `booked + free`. */
  lessonsLeft: number
  booked: number
  free: number
  issues: Record<PackageIssue, number>
  /** Total price of the `unpaid` packages. */
  unpaidCents: number
}

export function packagesSummary(packages: readonly LessonPackage[], now: Date): PackagesSummary {
  const active = packages.filter((pkg) => bought(pkg, now) && isAvailable(pkg, now))
  let booked = 0
  let free = 0
  for (const pkg of active) {
    if (pkg.kind !== 'LESSONS') continue
    const left = Math.max(0, pkg.capacity - pkg.usedCredits)
    const taken = Math.min(Math.max(0, pkg.bookedCredits), left)
    booked += taken
    free += left - taken
  }
  const count = (issue: PackageIssue) => packages.filter((pkg) => hasIssue(pkg, issue, now))
  return {
    active: active.length,
    lessonsLeft: booked + free,
    booked,
    free,
    issues: {
      ending: count('ending').length,
      unpaid: count('unpaid').length,
    },
    unpaidCents: count('unpaid').reduce((sum, pkg) => sum + pkg.priceCents, 0),
  }
}
