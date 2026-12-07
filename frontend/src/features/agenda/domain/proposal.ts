/**
 * What the session editor proposes when a client is picked: port of Swift
 * `AppointmentSelection.propose` (paola_gestionale/Sources/PaolaApp/BusinessViews/
 * AppointmentSelection.swift) and `SessionEditor.configureAdditional`, adapted to the backend
 * model (plan.md "Session editor"):
 *
 * - configured = the client `preferredServiceId` / `preferredRateId`;
 * - previous = the snapshot of the last appointment. Older snapshots infer the service
 *   from the package or configured service; rates are inferred from the saved price.
 * - a preset start (the "+" of an hour) wins over the proposed time, and the time notices are
 *   then skipped (they would describe a time that is not used).
 */
import i18n from 'i18next'
import type {
  CalendarSlot,
  ClientDetail,
  LessonPackage,
  LocalDateTime,
  ServiceRate,
  TrainingService,
  Uuid,
} from '@/api/types'
import { compatiblePackages, isAvailable as isPackageAvailable } from '@/features/packages/domain/status'
import { byServiceName } from '@/features/services/domain/search'
import { activeRates } from '@/features/services/domain/draft'
import { formatLocalDateTime, parseTime } from '@/lib/dates'
import { availableHours, isAvailable, suggestedDays } from './suggestions'

/** Swift default when a service has no duration. */
const FALLBACK_DURATION = 60

type Preferences = Pick<
  ClientDetail,
  | 'id'
  | 'preferredServiceId'
  | 'preferredRateId'
  | 'lastAppointmentServiceId'
  | 'preferredPackageId'
  | 'preferredTime'
  | 'preferredDurationMinutes'
  | 'preferredPriceCents'
>

type Busy = Pick<CalendarSlot, 'id' | 'type' | 'start' | 'end' | 'status'>

export interface Snapshot {
  serviceId: Uuid | null
  /** Minutes since midnight of the previous start. */
  time: number | null
  durationMinutes: number | null
  priceCents: number | null
  packageId: Uuid | null
}

/** The client's "previous appointment" snapshot, `null` when the backend has none. */
export function snapshotOf(
  client: Preferences,
  packages: readonly LessonPackage[],
): Snapshot | null {
  const time = parseTime(client.preferredTime)
  if (
    client.lastAppointmentServiceId == null &&
    time === null &&
    client.preferredDurationMinutes === null &&
    client.preferredPriceCents === null &&
    client.preferredPackageId === null
  ) {
    return null
  }
  const pkg = packages.find((item) => item.id === client.preferredPackageId)
  return {
    serviceId: client.lastAppointmentServiceId ?? pkg?.serviceId ?? client.preferredServiceId,
    time,
    durationMinutes: client.preferredDurationMinutes,
    priceCents: client.preferredPriceCents,
    packageId: client.preferredPackageId,
  }
}

export interface ProposalInput {
  client: Preferences
  services: readonly TrainingService[]
  packages: readonly LessonPackage[]
  /** Calendar slots of the weeks from today to next Friday (sessions + unavailability). */
  busy: readonly Busy[]
  now: Date
  /** The "+" of an hour: kept as the start. */
  presetStart?: LocalDateTime | null
  /** Service of the attended session when no previous service has been recorded. */
  fallbackServiceId?: Uuid | null
}

export interface Proposal {
  serviceId: Uuid | null
  durationMinutes: number
  rateId: Uuid | null
  priceCents: number
  packageId: Uuid | null
  start: LocalDateTime
  /** Swift "Scelte proposte". */
  notices: string[]
}

type NoticeKey =
  | 'preferredServiceInactive'
  | 'preferredRateMissing'
  | 'previousServiceInactive'
  | 'noQuickHours'
  | 'previousTimeUnavailable'
  | 'previousPackageUnavailable'

const notice = (key: NoticeKey) => i18n.t(`agenda:editor.notices.${key}`)

/** `now` rounded up to the next 5 minutes (the time input steps by 5). */
function roundedNow(now: Date): LocalDateTime {
  const minutes = Math.ceil((now.getMinutes() + now.getSeconds() / 60) / 5) * 5
  return formatLocalDateTime(
    new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), minutes),
  )
}

function at(day: Date, minutes: number): LocalDateTime {
  return formatLocalDateTime(
    new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      Math.floor(minutes / 60),
      minutes % 60,
    ),
  )
}

/** Swift `AppointmentSelection.propose`, adapted (see the module comment). */
export function proposeAppointment({
  client,
  services,
  packages,
  busy,
  now,
  presetStart = null,
  fallbackServiceId = null,
}: ProposalInput): Proposal {
  const previous = snapshotOf(client, packages)
  const active = services
    .filter((service) => !service.archived && !service.importedPackagesOnly)
    .sort(byServiceName)
  const configured = active.find((service) => service.id === client.preferredServiceId)
  const defaultService = configured ?? active.find((item) => item.id === previous?.serviceId) ??
    active.find((item) => item.id === fallbackServiceId) ?? active[0] ?? null
  const durationFor = (service: TrainingService | null) =>
    (previous?.serviceId === service?.id ? previous?.durationMinutes : null) ??
    service?.durationMinutes ?? FALLBACK_DURATION
  const schedules = new Map<TrainingService | null, ReturnType<typeof proposeSchedule>>()
  const scheduleFor = (service: TrainingService | null) => {
    const schedule = schedules.get(service) ??
      proposeSchedule(durationFor(service), previous?.time, busy, now, presetStart)
    schedules.set(service, schedule)
    return schedule
  }
  const candidates = packages.flatMap((pkg) => {
    if (pkg.clientId !== client.id) return []
    const service = services.find((item) => item.id === pkg.serviceId && !item.archived)
    if (!service || !isPackageAvailable(pkg, scheduleFor(service).start)) return []
    return [{ pkg, service }]
  }).sort((a, b) => a.pkg.purchasedOn.localeCompare(b.pkg.purchasedOn))
  const saved = candidates.find(({ pkg }) => pkg.id === previous?.packageId)
  const selected = (saved?.pkg.kind === 'LESSONS' ? saved : undefined) ??
    candidates.find(({ pkg }) => pkg.kind === 'LESSONS') ??
    (saved && (saved.service === defaultService || saved.service.importedPackagesOnly) ? saved : undefined)
  const service = selected?.service ?? defaultService
  const sameService =
    previous !== null && previous.serviceId !== null && previous.serviceId === service?.id
  const options: ServiceRate[] = service ? activeRates(service) : []
  let rate: ServiceRate | null = options[0] ?? null
  let price = rate?.priceCents ?? 0
  const notices: string[] = []

  if (client.preferredServiceId !== null && !configured)
    notices.push(notice('preferredServiceInactive'))
  if (
    sameService &&
    previous.priceCents !== null &&
    (previous.packageId === null || previous.priceCents > 0)
  ) {
    price = previous.priceCents
    rate =
      options.find(
        (option) => option.priceCents === price && option.id === client.preferredRateId,
      ) ??
      options.find((option) => option.priceCents === price) ??
      null
  } else if (configured && service === configured) {
    if (client.preferredRateId !== null) {
      const preferred = options.find((option) => option.id === client.preferredRateId)
      if (preferred) {
        rate = preferred
        price = preferred.priceCents
      } else {
        notices.push(notice('preferredRateMissing'))
      }
    }
  } else if (previous?.serviceId != null && !sameService &&
      !services.some((item) => item.id === previous.serviceId && !item.archived &&
        (!item.importedPackagesOnly || candidates.some((candidate) => candidate.service === item)))) {
    notices.push(notice('previousServiceInactive'))
  }

  const durationMinutes = durationFor(service)
  const { start, notices: scheduleNotices } = scheduleFor(service)
  notices.push(...scheduleNotices)

  const packageId = selected?.pkg.id ?? null
  if (previous?.packageId && !saved) notices.push(notice('previousPackageUnavailable'))

  return {
    serviceId: service?.id ?? null,
    durationMinutes,
    rateId: rate?.id ?? null,
    priceCents: price,
    packageId,
    start,
    notices,
  }
}

function proposeSchedule(
  durationMinutes: number,
  previousTime: number | null | undefined,
  busy: readonly Busy[],
  now: Date,
  presetStart: LocalDateTime | null,
) {
  const notices: string[] = []
  let start: LocalDateTime
  if (presetStart) {
    start = presetStart
  } else {
    const days = suggestedDays(now)
    const candidates = days.flatMap((day) => availableHours(day, durationMinutes, busy, null, now))
    let preferred: LocalDateTime | null = null
    if (previousTime != null) {
      const nowValue = formatLocalDateTime(now)
      for (const day of days) {
        const candidate = at(day, previousTime)
        if (candidate >= nowValue && isAvailable(candidate, durationMinutes, busy)) {
          preferred = candidate
          break
        }
      }
    }
    start = preferred ?? candidates[0] ?? roundedNow(now)
    if (candidates.length === 0 && preferred === null) {
      notices.push(notice('noQuickHours'))
    } else if (previousTime != null && preferred === null) {
      notices.push(notice('previousTimeUnavailable'))
    }
  }

  return { start, notices }
}

export interface ParticipantDefaults {
  rateId: Uuid | null
  priceCents: number
  /** `undefined` when the package is not to be touched (service change). */
  packageId?: Uuid | null
}

/**
 * Swift `SessionEditor.configureAdditional`: rate and price of an added participant for the
 * session service (their preferred rate when they prefer this service, else the snapshot price
 * when the snapshot is of this service, else the default rate); with `updatePackage` also the
 * snapshot package when it can pay for this session.
 */
export function participantDefaults({
  client,
  service,
  packages,
  at: start,
  updatePackage,
  preferAvailablePackage = false,
}: {
  client: Preferences | null
  service: TrainingService | null
  packages: readonly LessonPackage[]
  at: LocalDateTime
  updatePackage: boolean
  preferAvailablePackage?: boolean
}): ParticipantDefaults {
  const options = service ? activeRates(service) : []
  let rate: ServiceRate | null = options[0] ?? null
  let price = rate?.priceCents ?? 0
  const previous = client ? snapshotOf(client, packages) : null
  if (service && client?.preferredServiceId === service.id) {
    rate = options.find((option) => option.id === client.preferredRateId) ?? options[0] ?? null
    price = rate?.priceCents ?? 0
  } else if (service && previous?.serviceId === service.id) {
    if (previous.priceCents !== null) {
      price = previous.priceCents
      rate = options.find((option) => option.priceCents === price) ?? null
    }
  }
  const result: ParticipantDefaults = { rateId: rate?.id ?? null, priceCents: price }
  if (updatePackage) {
    const eligible = compatiblePackages({ packages, clientId: client?.id ?? null, serviceId: service?.id ?? null, at: start })
    result.packageId = eligible.find((pkg) => pkg.id === previous?.packageId)?.id ??
      (preferAvailablePackage ? eligible.find((pkg) => pkg.kind === 'LESSONS')?.id : undefined) ?? null
  }
  return result
}
