import type { TFunction } from 'i18next'
import { ApiRequestError, NetworkError } from '@/api/http'

export type AdminErrorCode =
  | 'EMAIL_TAKEN'
  | 'STUDIO_INACTIVE'
  | 'SELF_DEACTIVATION'
  | 'SELF_DEMOTION'
  | 'SELF_RESET'
  | 'ACCOUNT_INACTIVE'
  | 'LAST_ADMIN'

const CODES: readonly string[] = [
  'EMAIL_TAKEN',
  'STUDIO_INACTIVE',
  'SELF_DEACTIVATION',
  'SELF_DEMOTION',
  'SELF_RESET',
  'ACCOUNT_INACTIVE',
  'LAST_ADMIN',
] satisfies AdminErrorCode[]

/** The business error code of a failed admin request, when it is one the UI knows. */
export function adminErrorCode(error: unknown): AdminErrorCode | null {
  const code = error instanceof ApiRequestError ? error.code : null
  return code && CODES.includes(code) ? (code as AdminErrorCode) : null
}

/** A user-facing message for a failed admin request (business code, network or generic). */
export function adminErrorMessage(error: unknown, t: TFunction<['admin', 'common']>): string {
  if (error instanceof NetworkError) return t('common:errors.network')
  const code = adminErrorCode(error)
  return code ? t(`admin:errors.codes.${code}`) : t('admin:errors.action')
}
