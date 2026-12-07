/**
 * Package state derived from the backend counters: expiry, residual credits, which packages a
 * session participant may use. Ports of Swift `SessionPackageChoices`
 * (paola_gestionale/Sources/PaolaApp/BusinessViews/AdditionalParticipantEditor.swift), adapted
 * to the package service rule (a package pays only for sessions of its own service).
 */
import i18n from 'i18next'
import type { LessonPackage, LocalDateTime, Uuid } from '@/api/types'
import { formatDay, parseLocalDateTime } from '@/lib/dates'

type Instant = LocalDateTime | Date

function time(value: Instant): number {
  const date = typeof value === 'string' ? parseLocalDateTime(value) : value
  return date ? date.getTime() : Number.NaN
}

/**
 * `true` when the package cannot be used at `at` (backend `expiresOn < at`). The UI always
 * stores the Swift "Ultimo giorno utilizzabile" as `<day>T23:59:59`, so the last day is
 * included; a bare day (`"YYYY-MM-DD"`, midnight) asks "is it still usable on that day?".
 */
export function isExpiredAt(pkg: Pick<LessonPackage, 'expiresOn'>, at: Instant): boolean {
  return pkg.expiresOn !== null && time(pkg.expiresOn) < time(at)
}

/** Residual lessons of a LESSONS package (negative = overdraft), `null` for TIME packages. */
export function remaining(
  pkg: Pick<LessonPackage, 'kind' | 'capacity' | 'usedCredits'>,
): number | null {
  return pkg.kind === 'LESSONS' ? pkg.capacity - pkg.usedCredits : null
}

/** `true` for a LESSONS package with no residual lesson. */
export function isExhausted(
  pkg: Pick<LessonPackage, 'kind' | 'capacity' | 'usedCredits'>,
): boolean {
  const left = remaining(pkg)
  return left !== null && left <= 0
}

/** Swift "Solo pacchetti con lezioni disponibili": not expired at `at` and not exhausted. */
export function isAvailable(pkg: LessonPackage, at: Instant = new Date()): boolean {
  return !isExpiredAt(pkg, at) && !isExhausted(pkg)
}

export function usablePackageServiceIds(
  packages: readonly LessonPackage[],
  at = new Date(),
): Set<Uuid> {
  return new Set(
    packages
      .filter((pkg) => isAvailable(pkg, at))
      .map((pkg) => pkg.serviceId),
  )
}

export interface CompatiblePackagesInput {
  packages: readonly LessonPackage[]
  clientId: Uuid | null
  /** `null` means no service; `undefined` allows choosing a package before the service. */
  serviceId: Uuid | null | undefined
  /** Session start. */
  at: Instant
  /** The package already chosen (edit): always listed for the same client. */
  selectedId?: Uuid | null
}

/**
 * Packages a participant may use: same client, same service as the session,
 * not expired at the start (last day included), LESSONS with residual
 * credits. The selected package stays listed. Oldest purchase first (Swift).
 */
export function compatiblePackages({
  packages,
  clientId,
  serviceId,
  at,
  selectedId = null,
}: CompatiblePackagesInput): LessonPackage[] {
  if (!clientId) return []
  return packages
    .filter((pkg) => {
      if (pkg.clientId !== clientId) return false
      if (selectedId && pkg.id === selectedId) return true
      return (
        (serviceId === undefined || pkg.serviceId === serviceId) &&
        !isExpiredAt(pkg, at) &&
        !isExhausted(pkg)
      )
    })
    .sort((a, b) => time(a.purchasedOn) - time(b.purchasedOn))
}

export function availableLessons(pkg: LessonPackage): string {
  return pkg.kind === 'TIME' ? i18n.t('packages:row.time') :
    i18n.t('packages:label.available', { count: remaining(pkg) ?? 0, capacity: pkg.capacity })
}

export function packagePayment(pkg: LessonPackage): string {
  return i18n.t(pkg.paid ? 'packages:payment.packagePaid' : 'packages:payment.packageUnpaid')
}

export function packageLabel(pkg: LessonPackage, formatAmount: (cents: number) => string): string {
  if (pkg.kind === 'LESSONS') {
    return i18n.t('packages:label.lessonSelection', {
      lessons: availableLessons(pkg),
      price: formatAmount(pkg.priceCents),
      payment: packagePayment(pkg),
    })
  }
  const validity = pkg.expiresOn
      ? i18n.t('packages:label.timeUntil', { date: formatDay(pkg.expiresOn) })
      : i18n.t('packages:label.timeOpen')
  return `${validity} · ${packagePayment(pkg)}`
}
