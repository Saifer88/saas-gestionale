/**
 * Package state derived from the backend counters: expiry, residual credits, which packages a
 * session participant may use. Ports of Swift `SessionPackageChoices`
 * (paola_gestionale/Sources/PaolaApp/BusinessViews/AdditionalParticipantEditor.swift), adapted
 * to the package service rule (a package pays only for sessions of its own service).
 */
import i18n from 'i18next'
import type {
  LessonPackage,
  LocalDateTime,
  PackagePurchaseDraft,
  SessionDetail,
  Uuid,
} from '@/api/types'
import {
  addDays,
  endOfDayLocalDateTime,
  formatDay,
  formatLocalDateTime,
  parseLocalDate,
  parseLocalDateTime,
} from '@/lib/dates'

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

/**
 * Lessons neither completed nor booked (≤ 0 = used up, negative = overbooked); `null` for
 * TIME packages. `own`: bookings of the session being edited, already in `bookedCredits`.
 */
export function freeLessons(
  pkg: Pick<LessonPackage, 'kind' | 'capacity' | 'usedCredits' | 'bookedCredits'>,
  own = 0,
): number | null {
  return pkg.kind === 'LESSONS' ? pkg.capacity - pkg.usedCredits - pkg.bookedCredits + own : null
}

export interface RenewablePackageInput {
  packages: readonly LessonPackage[]
  clientId: Uuid | null
  /** `undefined`: any service (package chosen before the service); `null`: none chosen yet. */
  serviceId: Uuid | null | undefined
  at: Instant
  /** Package ids used by the session being edited (one entry per participant). */
  ownBookings?: readonly Uuid[]
}

/**
 * The package to offer as a renewal when booking: the client has nothing left to book with
 * for the service (every LESSONS package used up between completed and booked lessons, no
 * valid TIME package) and the latest LESSONS purchase is used up. `null` otherwise.
 */
export function renewablePackage({
  packages,
  clientId,
  serviceId,
  at,
  ownBookings = [],
}: RenewablePackageInput): LessonPackage | null {
  if (!clientId || serviceId === null) return null
  const own = (pkg: LessonPackage) => ownBookings.filter((id) => id === pkg.id).length
  const free = (pkg: LessonPackage) => freeLessons(pkg, own(pkg))
  const candidates = packages.filter(
    (pkg) => pkg.clientId === clientId && (serviceId === undefined || pkg.serviceId === serviceId),
  )
  const bookable = candidates.some(
    (pkg) => !isExpiredAt(pkg, at) && (pkg.kind === 'TIME' || (free(pkg) ?? 0) > 0),
  )
  if (bookable) return null
  const latest = candidates
    .filter((pkg) => pkg.kind === 'LESSONS')
    .reduce<LessonPackage | null>(
      (best, pkg) => (!best || time(pkg.purchasedOn) > time(best.purchasedOn) ? pkg : best),
      null,
    )
  return latest && (free(latest) ?? 0) <= 0 ? latest : null
}

/**
 * Same package bought again `now`, unpaid: same client, service, kind, lessons, price,
 * payment method and accounting. An expiry keeps its length from the new purchase day.
 */
export function renewalDraft(pkg: LessonPackage, now: Date): PackagePurchaseDraft {
  const purchased = parseLocalDate(pkg.purchasedOn.slice(0, 10))
  const expires = pkg.expiresOn ? parseLocalDate(pkg.expiresOn.slice(0, 10)) : null
  const validDays =
    purchased && expires ? Math.round((expires.getTime() - purchased.getTime()) / 86_400_000) : null
  const draft: PackagePurchaseDraft = {
    clientId: pkg.clientId,
    serviceId: pkg.serviceId,
    kind: pkg.kind,
    purchasedOn: formatLocalDateTime(now),
    priceCents: pkg.priceCents,
    paid: false,
    expiresOn: validDays === null ? null : endOfDayLocalDateTime(addDays(now, validDays)),
    notes: '',
    paymentMethod: pkg.paymentMethod,
    invoiceDate: null,
    black: pkg.black,
  }
  if (pkg.kind === 'LESSONS') draft.capacity = pkg.capacity
  return draft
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

/**
 * Multi-planning: which package of `chain` (the participant's package, then its renewals) pays
 * for each start, in order; a lesson goes to the first package not expired at its start with a
 * free lesson left. `null` = not covered (it would overbook). TIME packages cover until expiry.
 */
export function allocateLessons(
  starts: readonly LocalDateTime[],
  chain: readonly LessonPackage[],
): (Uuid | null)[] {
  const left = new Map(chain.map((pkg) => [pkg.id, freeLessons(pkg) ?? Number.POSITIVE_INFINITY]))
  return starts.map((start) => {
    const pkg = chain.find((item) => (left.get(item.id) ?? 0) > 0 && !isExpiredAt(item, start))
    if (!pkg) return null
    left.set(pkg.id, (left.get(pkg.id) ?? 0) - 1)
    return pkg.id
  })
}

export type LessonSlot = 'done' | 'booked' | 'free' | 'over'

/**
 * One entry per lesson of a LESSONS package, in order: completed, then booked, then free.
 * Lessons beyond the capacity (overbooking) are `over`. `null` for TIME packages.
 */
export function lessonSlots(
  pkg: Pick<LessonPackage, 'kind' | 'capacity' | 'usedCredits' | 'bookedCredits'>,
): LessonSlot[] | null {
  if (pkg.kind !== 'LESSONS') return null
  const used = Math.max(0, pkg.usedCredits)
  const booked = Math.max(0, pkg.bookedCredits)
  const total = Math.max(pkg.capacity, used + booked)
  return Array.from({ length: total }, (_, index) =>
    index >= pkg.capacity ? 'over' : index < used ? 'done' : index < used + booked ? 'booked' : 'free',
  )
}

/**
 * Position (0-based) of a session among the lessons of a package, in the order of the squares
 * (`lessonSlots`): completed lessons by start, then booked ones by start. One lesson per
 * participant using the package, as the backend counts credits. `null` when the session takes
 * no lesson of the package (cancelled, no-show, another package).
 */
export function lessonIndex(
  sessions: readonly Pick<SessionDetail, 'id' | 'startDate' | 'status' | 'participants'>[],
  packageId: Uuid,
  sessionId: Uuid,
): number | null {
  const lessons = (statuses: readonly SessionDetail['status'][]) =>
    sessions
      .filter((session) => statuses.includes(session.status))
      .flatMap((session) =>
        session.participants
          .filter((participant) => participant.packageId === packageId)
          .map(() => session),
      )
      .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id))
  const order = [...lessons(['COMPLETED']), ...lessons(['PLANNED', 'PROVISIONAL'])]
  const index = order.findIndex((session) => session.id === sessionId)
  return index < 0 ? null : index
}

/** Lessons per kind in display order, only the non-zero groups. */
export function lessonCounts(slots: readonly LessonSlot[]): { kind: LessonSlot; count: number }[] {
  return (['done', 'booked', 'free', 'over'] as const)
    .map((kind) => ({ kind, count: slots.filter((slot) => slot === kind).length }))
    .filter(({ count }) => count > 0)
}

/** "4 completate · 2 prenotate · 4 disponibili"; `null` for TIME packages. */
export function lessonUsageSummary(
  pkg: Pick<LessonPackage, 'kind' | 'capacity' | 'usedCredits' | 'bookedCredits'>,
): string | null {
  const slots = lessonSlots(pkg)
  if (!slots || slots.length === 0) return null
  return lessonCounts(slots)
    .map(({ kind, count }) => i18n.t(`packages:usage.${kind}`, { count }))
    .join(' · ')
}

/** Below this share of lessons left a package is "ending" (last lessons). */
const LOW_SHARE = 0.2

/**
 * Lesson state of a LESSONS package for compact badges: `done` when every lesson is done,
 * `booked` when the rest is all booked (nothing left to book), `low` when less than 20% of the
 * lessons are left, else `ok`. `null` for TIME packages.
 */
export function creditState(
  pkg: Pick<LessonPackage, 'kind' | 'capacity' | 'usedCredits' | 'bookedCredits'>,
): 'ok' | 'low' | 'booked' | 'done' | null {
  if (pkg.kind !== 'LESSONS' || pkg.capacity <= 0) return null
  if (pkg.usedCredits >= pkg.capacity) return 'done'
  if (pkg.capacity - pkg.usedCredits - pkg.bookedCredits <= 0) return 'booked'
  return (pkg.capacity - pkg.usedCredits) / pkg.capacity < LOW_SHARE ? 'low' : 'ok'
}
