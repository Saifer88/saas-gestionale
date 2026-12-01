/**
 * Client form values, normalisation and validation: port of Swift `ClientDraft.validated()`
 * (paola_gestionale/Sources/PaolaCore/ClientDraft.swift).
 *
 * Validation returns error *codes*; the Italian texts live in `clients.json` → `validation.*`.
 */
import { z } from 'zod'
import type { ClientDetail, ClientDraftBody, LocalDate, Uuid } from '@/api/types'
import { parseLocalDate, todayLocalDate, toLocalDateTime } from '@/lib/dates'
import { spaces } from '@/lib/text'

/** Editor state. Dates are `YYYY-MM-DD`; empty strings mean "not set". */
export interface ClientFormValues {
  firstName: string
  lastName: string
  phone: string
  email: string
  taxCode: string
  billingAddress: string
  /** `null` = the "Data di nascita" switch is off. */
  birthDate: LocalDate | null
  notes: string
  anamnesis: string
  physicalAnalysis: string
  preferredServiceId: Uuid | null
  preferredRateId: Uuid | null
  joinedOn: LocalDate
}

export type ClientDraftErrorCode =
  'missingName' | 'invalidEmail' | 'invalidDate' | 'invalidPreference'

export interface ClientDraftIssue {
  code: ClientDraftErrorCode
  field: keyof ClientFormValues
}

/** Thrown by {@link validateDraft} with the first failing rule (Swift order). */
export class ClientDraftError extends Error {
  readonly code: ClientDraftErrorCode
  constructor(code: ClientDraftErrorCode) {
    super(code)
    this.name = 'ClientDraftError'
    this.code = code
  }
}

export function emptyDraft(today: LocalDate = todayLocalDate()): ClientFormValues {
  return {
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    taxCode: '',
    billingAddress: '',
    birthDate: null,
    notes: '',
    anamnesis: '',
    physicalAnalysis: '',
    preferredServiceId: null,
    preferredRateId: null,
    joinedOn: today,
  }
}

/** Swift `ClientDraft(client:)`. */
export function detailToDraft(client: ClientDetail): ClientFormValues {
  return {
    firstName: client.firstName,
    lastName: client.lastName,
    phone: client.phone,
    email: client.email,
    taxCode: client.taxCode,
    billingAddress: client.billingAddress,
    birthDate: client.birthDate ?? null,
    notes: client.notes,
    anamnesis: client.anamnesis,
    physicalAnalysis: client.physicalAnalysis,
    preferredServiceId: client.preferredServiceId ?? null,
    preferredRateId: client.preferredRateId ?? null,
    joinedOn: client.joinedOn.slice(0, 10),
  }
}

/** The normalisation part of `validated()`: spaces, trims, email lower-case, tax code upper-case. */
export function normalizeDraft(values: ClientFormValues): ClientFormValues {
  return {
    ...values,
    firstName: spaces(values.firstName),
    lastName: spaces(values.lastName),
    phone: spaces(values.phone),
    email: values.email.trim().toLowerCase(),
    taxCode: values.taxCode.trim().toUpperCase(),
    billingAddress: values.billingAddress.trim(),
    notes: values.notes.trim(),
    anamnesis: values.anamnesis.trim(),
    physicalAnalysis: values.physicalAnalysis.trim(),
  }
}

const FORBIDDEN_IN_EMAIL = /[\s\p{Cc}\p{Cf}\u0085]/u
const FORBIDDEN_IN_LOCAL = /[(),:;<>[\]\\"]/
const DOMAIN_LABEL = /^[\p{L}\p{M}\p{N}-]+$/u

/** Port of Swift `ClientDraft.isValidEmail` (deliberately simple, no RFC parser). */
export function isValidEmail(email: string): boolean {
  if (FORBIDDEN_IN_EMAIL.test(email)) return false
  const parts = email.split('@')
  if (parts.length !== 2) return false
  const [local = '', domain = ''] = parts
  if (
    local === '' ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..') ||
    FORBIDDEN_IN_LOCAL.test(local)
  ) {
    return false
  }
  const labels = domain.split('.')
  return (
    labels.length >= 2 &&
    labels.every(
      (label) =>
        label !== '' && !label.startsWith('-') && !label.endsWith('-') && DOMAIN_LABEL.test(label),
    )
  )
}

/** Every failing rule of an already normalised draft, in Swift order. */
export function draftIssues(draft: ClientFormValues): ClientDraftIssue[] {
  const issues: ClientDraftIssue[] = []
  if (!draft.firstName) issues.push({ code: 'missingName', field: 'firstName' })
  if (!draft.lastName) issues.push({ code: 'missingName', field: 'lastName' })
  if (draft.email && !isValidEmail(draft.email)) {
    issues.push({ code: 'invalidEmail', field: 'email' })
  }
  if (!parseLocalDate(draft.joinedOn)) issues.push({ code: 'invalidDate', field: 'joinedOn' })
  if (draft.preferredRateId && !draft.preferredServiceId) {
    issues.push({ code: 'invalidPreference', field: 'preferredRateId' })
  }
  return issues
}

/** Swift `validated()`: normalises, then throws {@link ClientDraftError} on the first failing rule. */
export function validateDraft(values: ClientFormValues): ClientFormValues {
  const normalized = normalizeDraft(values)
  const [first] = draftIssues(normalized)
  if (first) throw new ClientDraftError(first.code)
  return normalized
}

/**
 * Form schema for react-hook-form: issues carry the error *code* as message
 * (the component translates it). The parsed output is the normalised draft.
 */
export const clientDraftSchema = z
  .object({
    firstName: z.string(),
    lastName: z.string(),
    phone: z.string(),
    email: z.string(),
    taxCode: z.string(),
    billingAddress: z.string(),
    birthDate: z.string().nullable(),
    notes: z.string(),
    anamnesis: z.string(),
    physicalAnalysis: z.string(),
    preferredServiceId: z.string().nullable(),
    preferredRateId: z.string().nullable(),
    joinedOn: z.string(),
  })
  .superRefine((values, ctx) => {
    for (const issue of draftIssues(normalizeDraft(values))) {
      ctx.addIssue({ code: 'custom', path: [issue.field], message: issue.code })
    }
  })
  .transform((values) => normalizeDraft(values))

/** Normalised values → HTTP body (`""` for empty strings, `joinedOn` at local midnight). */
export function toDraftDto(values: ClientFormValues): ClientDraftBody {
  const birth = values.birthDate && parseLocalDate(values.birthDate) ? values.birthDate : null
  return {
    firstName: values.firstName,
    lastName: values.lastName,
    phone: values.phone,
    email: values.email,
    taxCode: values.taxCode,
    billingAddress: values.billingAddress,
    birthDate: birth,
    notes: values.notes,
    anamnesis: values.anamnesis,
    physicalAnalysis: values.physicalAnalysis,
    preferredServiceId: values.preferredServiceId,
    preferredRateId: values.preferredServiceId ? values.preferredRateId : null,
    joinedOn: toLocalDateTime(values.joinedOn),
  }
}
