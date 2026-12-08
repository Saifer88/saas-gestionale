/**
 * Package editor form: values, validation and DTOs. Port of Swift `PackageEditor`
 * (paola_gestionale/Sources/PaolaApp/BusinessViews/PackagesViews.swift) plus the new rule that
 * a package belongs to one service. The Swift "Ultimo giorno utilizzabile" is inclusive: every
 * expiry is sent as `<day>T23:59:59` (the backend compares `expiresOn < sessionStart`).
 */
import i18n from 'i18next'
import type {
  LessonPackage,
  PackageKind,
  PackagePurchaseDraft,
  PackageUpdateDraft,
  PaymentMethod,
  Uuid,
} from '@/api/types'
import { DEFAULT_PAYMENT_METHOD, defaultsToBlack } from '@/features/agenda/domain/payment'
import {
  addMonthsLocal,
  endOfDayLocalDateTime,
  parseLocalDate,
  toLocalDate,
  todayLocalDate,
} from '@/lib/dates'
import { editableMoney, MONEY_PARSE_ERROR, tryParseMoney } from '@/lib/money'

export const MIN_CAPACITY = 1
export const MAX_CAPACITY = 1000
export const DEFAULT_CAPACITY = 10
export const CAPACITY_SHORTCUTS = [5, 10, 20] as const
export const TIME_DURATIONS = [1, 3, 6] as const
export type TimeDuration = (typeof TIME_DURATIONS)[number]

export interface PackageFormValues {
  clientId: Uuid | null
  kind: PackageKind
  serviceId: Uuid | null
  /** LESSONS only. */
  capacity: number
  /** LESSONS: "Prevede una scadenza". */
  hasExpiry: boolean
  /** `YYYY-MM-DD`: LESSONS expiry, or the TIME expiry on edit. */
  expiryDay: string
  /** TIME on purchase: 1/3/6 months from the start day. `null` on edit (explicit `expiryDay`). */
  durationMonths: TimeDuration | null
  price: string
  paid: boolean
  paymentMethod: PaymentMethod
  black: boolean
  /** The user chose Bianco/Nero: the method no longer drives it (Swift `accountingEdited`). */
  accountingTouched: boolean
  /** `YYYY-MM-DD`: "Data di acquisto" / "Data di avvio". */
  purchaseDay: string
  notes: string
}

export type PackageField =
  'clientId' | 'serviceId' | 'capacity' | 'price' | 'purchaseDay' | 'expiryDay'
export type PackageErrors = Partial<Record<PackageField, string>>

export function isTimeDuration(value: unknown): value is TimeDuration {
  return (TIME_DURATIONS as readonly unknown[]).includes(value)
}

/** New purchase (Swift `PackageEditor(clientID:kind:)`): 10 lessons, cash → "Nero". */
export function initialPackageValues({
  kind = 'LESSONS',
  clientId = null,
  paymentMethod = DEFAULT_PAYMENT_METHOD,
  now = new Date(),
}: {
  kind?: PackageKind
  clientId?: Uuid | null
  paymentMethod?: PaymentMethod
  now?: Date
} = {}): PackageFormValues {
  const today = todayLocalDate(now)
  return {
    clientId,
    kind,
    serviceId: null,
    capacity: DEFAULT_CAPACITY,
    hasExpiry: false,
    expiryDay: today,
    durationMonths: 1,
    price: '',
    paid: false,
    paymentMethod,
    black: defaultsToBlack(paymentMethod),
    accountingTouched: false,
    purchaseDay: today,
    notes: '',
  }
}

/** Edit (Swift `PackageEditor(package:)`): the stored accounting choice is kept. */
export function packageToValues(pkg: LessonPackage): PackageFormValues {
  const purchaseDay = pkg.purchasedOn.slice(0, 10)
  return {
    clientId: pkg.clientId,
    kind: pkg.kind,
    serviceId: pkg.serviceId,
    capacity: pkg.capacity,
    hasExpiry: pkg.kind === 'TIME' || pkg.expiresOn !== null,
    expiryDay: pkg.expiresOn ? pkg.expiresOn.slice(0, 10) : purchaseDay,
    durationMonths: null,
    price: editableMoney(pkg.priceCents),
    paid: pkg.paid,
    paymentMethod: pkg.paymentMethod,
    black: pkg.black,
    accountingTouched: true,
    purchaseDay,
    notes: pkg.notes,
  }
}

/** Changing the method moves Bianco/Nero with it until the user picks one (Swift). */
export function withPaymentMethod(
  values: PackageFormValues,
  method: PaymentMethod,
): PackageFormValues {
  return {
    ...values,
    paymentMethod: method,
    black: values.accountingTouched ? values.black : defaultsToBlack(method),
  }
}

export function withAccounting(values: PackageFormValues, black: boolean): PackageFormValues {
  return { ...values, black, accountingTouched: true }
}

/** TIME expiry: start day + 1/3/6 months (Swift `Calendar.date(byAdding: .month)`), `YYYY-MM-DD`. */
export function timeExpiryDay(purchaseDay: string, months: number): string | null {
  const start = parseLocalDate(purchaseDay)
  return start ? toLocalDate(addMonthsLocal(start, months)) : null
}

/** Last usable day (`YYYY-MM-DD`) the form describes, `null` = no expiry. */
export function lastUsableDay(values: PackageFormValues): string | null {
  if (values.kind === 'TIME') {
    return values.durationMonths === null
      ? values.expiryDay
      : timeExpiryDay(values.purchaseDay, values.durationMonths)
  }
  return values.hasExpiry ? values.expiryDay : null
}

interface ValidationContext {
  /** Active (non-archived) clients: a new package needs one of them. */
  activeClientIds?: ReadonlySet<Uuid>
  /** Edit: lessons already used (the capacity cannot go below). */
  usedCredits?: number
  /** Edit: client and service are immutable and not validated. */
  editing?: boolean
}

/** Swift `validateForConfirmation` + "Seleziona un servizio." and the date fields. */
export function validatePackage(
  values: PackageFormValues,
  { activeClientIds, usedCredits = 0, editing = false }: ValidationContext = {},
): PackageErrors {
  const t = i18n.getFixedT(null, 'packages')
  const errors: PackageErrors = {}
  if (!editing) {
    if (!values.clientId || (activeClientIds && !activeClientIds.has(values.clientId))) {
      errors.clientId = t('editor.validation.client')
    }
    if (!values.serviceId) errors.serviceId = t('editor.validation.service')
  }
  if (values.kind === 'LESSONS') {
    if (
      !Number.isInteger(values.capacity) ||
      values.capacity < MIN_CAPACITY ||
      values.capacity > MAX_CAPACITY
    ) {
      errors.capacity = t('editor.validation.capacity')
    } else if (values.capacity < usedCredits) {
      errors.capacity = t('editor.validation.capacityUsed', { count: usedCredits })
    }
  }
  if (tryParseMoney(values.price) === null) errors.price = MONEY_PARSE_ERROR
  if (!parseLocalDate(values.purchaseDay)) errors.purchaseDay = t('editor.validation.date')
  const needsExpiryDay =
    (values.kind === 'LESSONS' && values.hasExpiry) ||
    (values.kind === 'TIME' && values.durationMonths === null)
  if (needsExpiryDay) {
    if (!parseLocalDate(values.expiryDay)) {
      errors.expiryDay = t('editor.validation.date')
    } else if (parseLocalDate(values.purchaseDay) && values.expiryDay < values.purchaseDay) {
      errors.expiryDay = t('editor.validation.expiryBeforePurchase')
    }
  }
  return errors
}

export function hasErrors(errors: PackageErrors): boolean {
  return Object.values(errors).some(Boolean)
}

function expiresOn(values: PackageFormValues): string | null {
  const day = lastUsableDay(values)
  return day ? endOfDayLocalDateTime(day) : null
}

/** Valid values (see {@link validatePackage}) → `POST /api/packages`. */
export function toPurchaseDto(values: PackageFormValues): PackagePurchaseDraft {
  const priceCents = tryParseMoney(values.price)
  if (!values.clientId || !values.serviceId || priceCents === null) {
    throw new Error('toPurchaseDto: invalid values')
  }
  const draft: PackagePurchaseDraft = {
    clientId: values.clientId,
    serviceId: values.serviceId,
    kind: values.kind,
    // Swift `startOfDay(purchasedOn)`.
    purchasedOn: `${values.purchaseDay}T00:00:00`,
    priceCents,
    paid: values.paid,
    expiresOn: expiresOn(values),
    notes: values.notes.trim(),
    paymentMethod: values.paymentMethod,
    invoiceDate: null,
    black: values.black,
  }
  // TIME packages have no lesson count: the backend default (10) is ignored for them.
  if (values.kind === 'LESSONS') draft.capacity = values.capacity
  return draft
}

/**
 * Valid values → `PUT /api/packages/{id}`. The purchase keeps its time of day when the day
 * does not change (the history order stays the same).
 */
export function toUpdateDto(values: PackageFormValues, pkg: LessonPackage): PackageUpdateDraft {
  const priceCents = tryParseMoney(values.price)
  if (priceCents === null) throw new Error('toUpdateDto: invalid price')
  const sameDay = pkg.purchasedOn.slice(0, 10) === values.purchaseDay
  return {
    purchasedOn: sameDay ? pkg.purchasedOn : `${values.purchaseDay}T00:00:00`,
    priceCents,
    paid: values.paid,
    capacity: values.kind === 'LESSONS' ? values.capacity : pkg.capacity,
    expiresOn: expiresOn(values),
    notes: values.notes.trim(),
    paymentMethod: values.paymentMethod,
    black: values.black,
  }
}

/** Dirty check: `accountingTouched` alone is not a change. */
export function sameValues(a: PackageFormValues, b: PackageFormValues): boolean {
  const { accountingTouched: _a, ...left } = a
  const { accountingTouched: _b, ...right } = b
  return JSON.stringify(left) === JSON.stringify(right)
}
