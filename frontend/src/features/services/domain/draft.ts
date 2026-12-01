/**
 * Service editor model: ports of Swift `ServiceDraft`, `ServiceTariffs.options` and the
 * checks of `BusinessRepository.saveService` (paola_gestionale/Sources/PaolaCore).
 *
 * {@link buildServiceDraft} turns the form into the single atomic request (`POST/PUT
 * /api/services` with `rates`): the service and its rates are saved in one transaction, rates
 * not listed are archived (nothing is physically deleted) and a listed archived rate is restored.
 */
import type { ServiceRate, TrainingService, TrainingServiceDraft, Uuid } from '@/api/types'
import { editableMoney, tryParseMoney } from '@/lib/money'
import { key } from '@/lib/text'

/** Swift `Stepper(value: $draft.durationMinutes, in: 5...480, step: 5)`. */
export const DURATION_MIN = 5
export const DURATION_MAX = 480
export const DURATION_STEP = 5
/** Swift `ServiceDraft.durationMinutes` default. */
export const DEFAULT_DURATION = 60

export interface RateFormValue {
  /** Stable React key: the rate id, or a local id for rates not saved yet. */
  key: string
  /** `null` for a rate that does not exist on the server yet. */
  id: Uuid | null
  name: string
  /** Editable money text (`"12,50"`), parsed with Swift `Money.parse` on save. */
  price: string
  durationMinutes: number
}

export interface ServiceFormValues {
  name: string
  durationMinutes: number
  /** Active rates in list order; the first one is the default ("Predefinita"). */
  rates: RateFormValue[]
  /** Archived rates (already archived, or removed in this editing session). */
  archivedRates: RateFormValue[]
}

let localCounter = 0

/** A local key for a rate that exists only in the form. */
export function localRateKey(): string {
  localCounter += 1
  return `new-${String(localCounter)}`
}

/** Rates in list order (`sortOrder`; the first active one is the default). Stable. */
export function orderedRates(rates: readonly ServiceRate[]): ServiceRate[] {
  return rates
    .map((rate, index) => ({ rate, index }))
    .sort((a, b) => a.rate.sortOrder - b.rate.sortOrder || a.index - b.index)
    .map(({ rate }) => rate)
}

/** The active rates of a service in list order. */
export function activeRates(service: TrainingService): ServiceRate[] {
  return orderedRates(service.rates.filter((rate) => !rate.archived))
}

export function newRate(name: string, durationMinutes: number): RateFormValue {
  return { key: localRateKey(), id: null, name, price: '', durationMinutes }
}

function rateValue(rate: ServiceRate): RateFormValue {
  return {
    key: rate.id,
    id: rate.id,
    name: rate.name,
    price: editableMoney(rate.priceCents),
    durationMinutes: rate.durationMinutes,
  }
}

/**
 * Initial form values. A new service starts like Swift: 60 minutes and one rate named
 * `defaultRateName` ("Standard"). A service without active rates gets one new rate, so the
 * "at least one rate" rule can be met.
 */
export function formValues(
  service: TrainingService | undefined,
  defaultRateName: string,
): ServiceFormValues {
  if (!service) {
    return {
      name: '',
      durationMinutes: DEFAULT_DURATION,
      rates: [newRate(defaultRateName, DEFAULT_DURATION)],
      archivedRates: [],
    }
  }
  const ordered = orderedRates(service.rates)
  const rates = ordered.filter((rate) => !rate.archived).map(rateValue)
  return {
    name: service.name,
    durationMinutes: service.durationMinutes,
    rates: rates.length ? rates : [newRate(defaultRateName, service.durationMinutes)],
    archivedRates: ordered.filter((rate) => rate.archived).map(rateValue),
  }
}

/** Clamps a duration into the stepper range; `null` when `value` is not a number. */
export function clampDuration(value: number): number | null {
  if (!Number.isFinite(value)) return null
  return Math.min(DURATION_MAX, Math.max(DURATION_MIN, Math.round(value)))
}

/**
 * Changes the service duration. Rates that had the old service duration follow it, so a
 * single-duration service never ends up with stale rate durations.
 */
export function withServiceDuration(
  values: ServiceFormValues,
  durationMinutes: number,
): ServiceFormValues {
  const previous = values.durationMinutes
  return {
    ...values,
    durationMinutes,
    rates: values.rates.map((rate) =>
      rate.durationMinutes === previous ? { ...rate, durationMinutes } : rate,
    ),
  }
}

/** Removes an active rate: saved rates move to the archived list, new ones disappear. */
export function removeRate(values: ServiceFormValues, rateKey: string): ServiceFormValues {
  const rate = values.rates.find((item) => item.key === rateKey)
  if (!rate || values.rates.length <= 1) return values
  return {
    ...values,
    rates: values.rates.filter((item) => item.key !== rateKey),
    archivedRates: rate.id ? [...values.archivedRates, rate] : values.archivedRates,
  }
}

/** Brings an archived rate back as the last active rate. */
export function restoreRate(values: ServiceFormValues, rateKey: string): ServiceFormValues {
  const rate = values.archivedRates.find((item) => item.key === rateKey)
  if (!rate) return values
  return {
    ...values,
    rates: [...values.rates, rate],
    archivedRates: values.archivedRates.filter((item) => item.key !== rateKey),
  }
}

export type ServiceErrorCode = 'missingName' | 'invalidDuration' | 'noRates'
export type RateErrorCode = 'missingRateName' | 'duplicateRateName' | 'invalidPrice'

export interface ServiceValidation {
  name?: ServiceErrorCode
  duration?: ServiceErrorCode
  form?: ServiceErrorCode
  rates: Record<string, { name?: RateErrorCode; price?: RateErrorCode } | undefined>
  /** Parsed prices by rate key (only when valid). */
  cents: Record<string, number>
  valid: boolean
}

function validDuration(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes >= DURATION_MIN && minutes <= DURATION_MAX
}

/**
 * Swift `saveService` checks: name required, duration in range, at least one rate, rate names
 * non-empty and distinct (`TextNormalization.key`), prices via `Money.parse` (never negative).
 */
export function validateService(values: ServiceFormValues): ServiceValidation {
  const result: ServiceValidation = { rates: {}, cents: {}, valid: true }
  if (!values.name.trim()) result.name = 'missingName'
  const durations = [values.durationMinutes, ...values.rates.map((rate) => rate.durationMinutes)]
  if (!durations.every(validDuration)) result.duration = 'invalidDuration'
  if (values.rates.length === 0) result.form = 'noRates'
  const seen = new Set<string>()
  for (const rate of values.rates) {
    const errors: { name?: RateErrorCode; price?: RateErrorCode } = {}
    const nameKey = key(rate.name)
    if (!nameKey) errors.name = 'missingRateName'
    else if (seen.has(nameKey)) errors.name = 'duplicateRateName'
    seen.add(nameKey)
    const cents = tryParseMoney(rate.price)
    if (cents === null) errors.price = 'invalidPrice'
    else result.cents[rate.key] = cents
    if (errors.name || errors.price) result.rates[rate.key] = errors
  }
  result.valid =
    !result.name &&
    !result.duration &&
    !result.form &&
    Object.values(result.rates).every((errors) => !errors)
  return result
}

/**
 * The request body that saves `values` (valid, see {@link validateService}) over `original`
 * (undefined = new service): the service fields and every active rate in list order
 * (`sortOrder` = position; `id` only for saved rates). `cents` comes from `validateService`.
 *
 * `description` and `colorHex` are not edited by the Swift app: the existing values are
 * re-sent unchanged.
 */
export function buildServiceDraft(
  original: TrainingService | undefined,
  values: ServiceFormValues,
  cents: Record<string, number>,
): TrainingServiceDraft {
  return {
    name: values.name.trim(),
    description: original?.description ?? '',
    durationMinutes: values.durationMinutes,
    colorHex: original?.colorHex ?? '',
    rates: values.rates.map((rate, index) => ({
      ...(rate.id ? { id: rate.id } : {}),
      name: rate.name.trim(),
      priceCents: cents[rate.key] ?? 0,
      durationMinutes: rate.durationMinutes,
      sortOrder: index,
    })),
  }
}

/** Whether two form states differ (dirty check). */
export function sameValues(a: ServiceFormValues, b: ServiceFormValues): boolean {
  const rates = (list: RateFormValue[]) =>
    JSON.stringify(
      list.map(({ key: k, name, price, durationMinutes }) => [k, name, price, durationMinutes]),
    )
  return (
    a.name === b.name &&
    a.durationMinutes === b.durationMinutes &&
    rates(a.rates) === rates(b.rates) &&
    rates(a.archivedRates) === rates(b.archivedRates)
  )
}
