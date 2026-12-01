import type {
  AccountRole,
  AdminAccount,
  AdminAccountCreate,
  AdminAccountUpdate,
  AdminStudio,
  AdminStudioDraft,
} from '@/api/types'

/** Studio choice meaning "create a new studio together with the account". */
export const NEW_STUDIO = '__new__'
export const DEFAULT_TIME_ZONE = 'Europe/Rome'

export interface AccountFormValues {
  displayName: string
  email: string
  role: AccountRole
  /** A studio id, or {@link NEW_STUDIO} (create only). */
  studioChoice: string
  /** Name of the new studio when `studioChoice` is {@link NEW_STUDIO}. */
  studioName: string
}

export type AccountFieldError = 'nameRequired' | 'emailRequired' | 'emailInvalid' | 'studioRequired'
export type AccountErrors = Partial<
  Record<'displayName' | 'email' | 'studioChoice' | 'studioName', AccountFieldError>
>

/** Same shape check as the backend `@Email`-level validation: something@something.tld. */
const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

export function initialAccountValues(
  account: AdminAccount | undefined,
  firstStudioId = '',
): AccountFormValues {
  if (!account) {
    return {
      displayName: '',
      email: '',
      role: 'user',
      studioChoice: firstStudioId,
      studioName: '',
    }
  }
  return {
    displayName: account.displayName,
    email: account.email,
    role: account.role,
    studioChoice: account.studioId,
    studioName: '',
  }
}

export function validateAccount(values: AccountFormValues): AccountErrors {
  const errors: AccountErrors = {}
  if (!values.displayName.trim()) errors.displayName = 'nameRequired'
  const email = values.email.trim()
  if (!email) errors.email = 'emailRequired'
  else if (!EMAIL_FORMAT.test(email)) errors.email = 'emailInvalid'
  if (!values.studioChoice) errors.studioChoice = 'studioRequired'
  else if (values.studioChoice === NEW_STUDIO && !values.studioName.trim()) {
    errors.studioName = 'studioRequired'
  }
  return errors
}

/** `POST /api/admin/accounts` body: exactly one of `studioId` / `studioName`. */
export function buildAccountCreate(values: AccountFormValues): AdminAccountCreate {
  const base = {
    email: values.email.trim(),
    displayName: values.displayName.trim(),
    role: values.role,
  }
  return values.studioChoice === NEW_STUDIO
    ? { ...base, studioName: values.studioName.trim() }
    : { ...base, studioId: values.studioChoice }
}

/** `PUT /api/admin/accounts/{id}` body. */
export function buildAccountUpdate(values: AccountFormValues): AdminAccountUpdate {
  return {
    email: values.email.trim(),
    displayName: values.displayName.trim(),
    role: values.role,
    studioId: values.studioChoice,
  }
}

export interface StudioFormValues {
  name: string
  timeZone: string
}

export type StudioErrors = Partial<Record<'name' | 'timeZone', 'nameRequired' | 'timeZoneInvalid'>>

export function initialStudioValues(studio: AdminStudio | undefined): StudioFormValues {
  return { name: studio?.name ?? '', timeZone: studio?.timeZone ?? DEFAULT_TIME_ZONE }
}

/** `true` for an IANA zone the runtime knows (`Europe/Rome`). */
export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('it-IT', { timeZone: value })
    return true
  } catch {
    return false
  }
}

export function validateStudio(values: StudioFormValues): StudioErrors {
  const errors: StudioErrors = {}
  if (!values.name.trim()) errors.name = 'nameRequired'
  if (!isValidTimeZone(values.timeZone.trim())) errors.timeZone = 'timeZoneInvalid'
  return errors
}

export function buildStudioDraft(values: StudioFormValues): AdminStudioDraft {
  return { name: values.name.trim(), timeZone: values.timeZone.trim() }
}
