/**
 * Session editor model: form values, validation and the `SessionDraftDto` body. Port of the
 * Swift `SessionEditor` state (paola_gestionale/Sources/PaolaApp/BusinessViews/
 * SessionEditor.swift) on the backend wire rules (plan.md "Data contract"):
 *
 * - every field is sent (`serviceId`, `courseId`, `invoiceDate` null clear; `notes: ""` clears);
 * - `participants` is always sent: the list replaces the stored one;
 * - one payment method for every participant (Swift); `black` follows the method on create
 *   (`defaultsToBlack`) and keeps the stored value on edit; `paid` is kept on edit;
 * - a participant with a package has no price field: `priceCents` 0 is sent and the price is
 *   not validated.
 */
import i18n from 'i18next'
import type {
  LessonPackage,
  LocalDateTime,
  PaymentMethod,
  ServiceRate,
  SessionDetail,
  SessionDraft,
  SessionStatus,
  TrainingService,
  Uuid,
} from '@/api/types'
import { editableMoney, MONEY_PARSE_ERROR, tryParseMoney } from '@/lib/money'
import { activeRates } from '@/features/services/domain/draft'
import { combineDateTime, formatLocalDateTime, parseLocalDate, parseTime } from '@/lib/dates'
import { DEFAULT_PAYMENT_METHOD, defaultsToBlack } from './payment'
import type { ParticipantDefaults, Proposal } from './proposal'

/** Swift `Stepper(value: $draft.durationMinutes, in: 5...480, step: 5)`. */
export const SESSION_DURATION_MIN = 5
export const SESSION_DURATION_MAX = 480
export const SESSION_DURATION_STEP = 5

export interface ParticipantValues {
  /** Stable React key (rows are added and removed). */
  key: string
  clientId: Uuid | null
  packageId: Uuid | null
  rateId: Uuid | null
  /** Editable money text (`"50,00"`). */
  price: string
  paid: boolean
  /** Stored accounting flag (edit); `null` follows the payment method (Swift default). */
  black: boolean | null
}

export interface SessionFormValues {
  /** `[0]` is the Swift "Cliente"; the others are "Partecipante 2…". */
  participants: ParticipantValues[]
  serviceId: Uuid | null
  paymentMethod: PaymentMethod
  /** `YYYY-MM-DD` */
  day: string
  /** `HH:mm` */
  time: string
  durationMinutes: number
  notes: string
}

let counter = 0
export function participantKey(): string {
  counter += 1
  return `p-${String(counter)}`
}

export function emptyParticipant(): ParticipantValues {
  return {
    key: participantKey(),
    clientId: null,
    packageId: null,
    rateId: null,
    price: editableMoney(0),
    paid: false,
    black: null,
  }
}

/** Splits a `LocalDateTime` into the date and time inputs. */
export function splitStart(start: LocalDateTime): { day: string; time: string } {
  return { day: start.slice(0, 10), time: start.slice(11, 16) }
}

/** The start of the form (`null` while the date or the time is invalid). */
export function startOf(values: Pick<SessionFormValues, 'day' | 'time'>): LocalDateTime | null {
  return parseLocalDate(values.day) ? combineDateTime(values.day, values.time) : null
}

/** A new appointment: the preset start (`inizio`) or `now` rounded up to 5 minutes. */
export function newSessionValues(
  presetStart: LocalDateTime | null,
  clientId: Uuid | null,
  now: Date,
): SessionFormValues {
  const minutes = Math.ceil((now.getMinutes() + now.getSeconds() / 60) / 5) * 5
  const start =
    presetStart ??
    formatLocalDateTime(
      new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), minutes),
    )
  return {
    participants: [{ ...emptyParticipant(), clientId }],
    serviceId: null,
    paymentMethod: DEFAULT_PAYMENT_METHOD,
    ...splitStart(start),
    durationMinutes: 60,
    notes: '',
  }
}

/** Rates offered for the session service (Swift `ServiceTariffs.options`). */
export function rateOptions(services: readonly TrainingService[], serviceId: Uuid | null) {
  const service = services.find((item) => item.id === serviceId)
  return service ? activeRates(service) : []
}

/** The stored session as form values (rate = the first one with the same price, Swift). */
export function sessionToValues(
  session: SessionDetail,
  services: readonly TrainingService[],
): SessionFormValues {
  const options = rateOptions(services, session.serviceId)
  const participants = session.participants.map((p): ParticipantValues => ({
    key: participantKey(),
    clientId: p.clientId,
    packageId: p.packageId,
    rateId: options.find((rate) => rate.priceCents === p.priceCents)?.id ?? null,
    price: editableMoney(p.priceCents),
    paid: p.paid,
    black: p.black,
  }))
  return {
    participants: participants.length ? participants : [emptyParticipant()],
    serviceId: session.serviceId,
    paymentMethod: session.participants[0]?.paymentMethod ?? DEFAULT_PAYMENT_METHOD,
    ...splitStart(session.startDate),
    durationMinutes: session.durationMinutes,
    notes: session.notes,
  }
}

export function sameSessionValues(a: SessionFormValues, b: SessionFormValues): boolean {
  const strip = (values: SessionFormValues) => ({
    ...values,
    participants: values.participants.map(({ key: _key, ...rest }) => rest),
  })
  return JSON.stringify(strip(a)) === JSON.stringify(strip(b))
}

/** Swift `selectRate`: the rate and its price (`null` = "Prezzo personalizzato"). */
export function withRate(
  participant: ParticipantValues,
  rateId: Uuid | null,
  options: readonly ServiceRate[],
): ParticipantValues {
  const rate = options.find((option) => option.id === rateId)
  return rate
    ? { ...participant, rateId: rate.id, price: editableMoney(rate.priceCents) }
    : { ...participant, rateId: null }
}

/** Swift `onChange(of: price)`: a price different from the rate price clears the rate. */
export function withPrice(
  participant: ParticipantValues,
  price: string,
  options: readonly ServiceRate[],
): ParticipantValues {
  const rate = options.find((option) => option.id === participant.rateId)
  const keepRate = rate && editableMoney(rate.priceCents) === price
  return { ...participant, price, rateId: keepRate ? participant.rateId : null }
}

/** Applies proposal/participant defaults (rate, price and, when given, the package). */
export function withDefaults(
  participant: ParticipantValues,
  defaults: ParticipantDefaults,
): ParticipantValues {
  return {
    ...participant,
    rateId: defaults.rateId,
    price: editableMoney(defaults.priceCents),
    packageId: defaults.packageId === undefined ? participant.packageId : defaults.packageId,
  }
}

/**
 * Service change: the participants keep only packages of the new service (plan rule). Returns
 * `removed` when at least one package was dropped (notice "…non è valido per il nuovo servizio").
 */
export function dropIncompatiblePackages(
  participants: readonly ParticipantValues[],
  serviceId: Uuid | null,
  packages: readonly LessonPackage[],
): { participants: ParticipantValues[]; removed: boolean } {
  let removed = false
  const next = participants.map((participant) => {
    if (!participant.packageId) return participant
    const pkg = packages.find((item) => item.id === participant.packageId)
    if (serviceId !== null && pkg?.serviceId === serviceId) return participant
    removed = true
    return { ...participant, packageId: null }
  })
  return { participants: next, removed }
}

/**
 * Swift service picker label: "Personal training · 50,00 €" or a range "40,00 € – 50,00 €";
 * " · disattivato" for an archived service. Just the name without rates.
 */
export function serviceLabel(
  service: TrainingService,
  formatAmount: (cents: number) => string,
): string {
  const prices = activeRates(service).map((rate) => rate.priceCents)
  let label = service.name
  if (prices.length) {
    const low = Math.min(...prices)
    const high = Math.max(...prices)
    label += ` · ${low === high ? formatAmount(low) : `${formatAmount(low)} – ${formatAmount(high)}`}`
  }
  return service.archived ? `${label}${i18n.t('agenda:editor.serviceArchived')}` : label
}

export interface SessionErrors {
  /** Swift alert text (missing client/service, empty participant row). */
  form?: string
  day?: string
  time?: string
  /** Price errors by participant key. */
  prices?: Record<string, string>
}

export function hasSessionErrors(errors: SessionErrors): boolean {
  return (
    !!errors.form || !!errors.day || !!errors.time || Object.keys(errors.prices ?? {}).length > 0
  )
}

/** Swift `save()` checks, in the same order, plus the date/time and price fields. */
export function validateSession(values: SessionFormValues): SessionErrors {
  const errors: SessionErrors = {}
  const [main, ...others] = values.participants
  if (!main?.clientId || !values.serviceId) {
    errors.form = i18n.t('agenda:editor.validation.clientAndService')
  } else if (others.some((participant) => !participant.clientId)) {
    errors.form = i18n.t('agenda:editor.validation.participantClient')
  }
  if (!parseLocalDate(values.day))
    errors.day = i18n.t('agenda:unavailability.validation.invalidDate')
  if (parseTime(values.time) === null) {
    errors.time = i18n.t('agenda:unavailability.validation.invalidTime')
  }
  const prices: Record<string, string> = {}
  for (const participant of values.participants) {
    if (participant.packageId === null && tryParseMoney(participant.price) === null)
      prices[participant.key] = MONEY_PARSE_ERROR
  }
  if (Object.keys(prices).length) errors.prices = prices
  return errors
}

/**
 * The `POST/PUT /api/agenda/sessions` body. Call after {@link validateSession}. `existing` keeps
 * the course and invoice date of an edited session.
 */
export function toSessionDraftDto(
  values: SessionFormValues,
  status: SessionStatus,
  existing?: Pick<SessionDetail, 'courseId' | 'invoiceDate'>,
): SessionDraft {
  const startDate = startOf(values)
  if (!startDate) throw new RangeError('Invalid session start')
  return {
    startDate,
    durationMinutes: values.durationMinutes,
    serviceId: values.serviceId,
    courseId: existing?.courseId ?? null,
    notes: values.notes.trim() ? values.notes : '',
    status,
    invoiceDate: existing?.invoiceDate ?? null,
    participants: values.participants.map((participant) => {
      if (!participant.clientId) throw new RangeError('Participant without client')
      const priceCents = participant.packageId === null ? tryParseMoney(participant.price) : 0
      if (priceCents === null) throw new RangeError('Invalid participant price')
      return {
        clientId: participant.clientId,
        priceCents,
        packageId: participant.packageId,
        paymentMethod: values.paymentMethod,
        paid: participant.paid,
        black:
          participant.packageId === null
            ? (participant.black ?? defaultsToBlack(values.paymentMethod))
            : false,
      }
    }),
  }
}

/** A new planned appointment with the proposal of the session editor (same as "Programma"). */
export function proposedDraft(
  clientId: Uuid,
  paymentMethod: PaymentMethod,
  proposal: Proposal,
): SessionDraft {
  const values = newSessionValues(proposal.start, clientId, new Date())
  return toSessionDraftDto(
    {
      ...values,
      serviceId: proposal.serviceId,
      paymentMethod,
      durationMinutes: proposal.durationMinutes,
      participants: values.participants.map((participant) =>
        withDefaults(participant, {
          rateId: proposal.rateId,
          priceCents: proposal.priceCents,
          packageId: proposal.packageId,
        }),
      ),
    },
    'PLANNED',
  )
}

/** A not yet saved draft as form values (rate = the first one with the same price). */
export function draftToValues(
  draft: SessionDraft,
  services: readonly TrainingService[],
): SessionFormValues {
  const options = rateOptions(services, draft.serviceId)
  const participants = (draft.participants ?? []).map((p): ParticipantValues => ({
    key: participantKey(),
    clientId: p.clientId,
    packageId: p.packageId,
    rateId: options.find((rate) => rate.priceCents === p.priceCents)?.id ?? null,
    price: editableMoney(p.priceCents),
    paid: p.paid,
    // Not saved yet: the accounting flag keeps following the payment method.
    black: null,
  }))
  return {
    participants: participants.length ? participants : [emptyParticipant()],
    serviceId: draft.serviceId,
    paymentMethod: draft.participants?.[0]?.paymentMethod ?? DEFAULT_PAYMENT_METHOD,
    ...splitStart(draft.startDate),
    durationMinutes: draft.durationMinutes,
    notes: draft.notes,
  }
}
