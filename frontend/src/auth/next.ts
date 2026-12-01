import { DEFAULT_PATH } from '@/app/sections'

/** Top-level route shown while the account must replace its temporary password. */
export const FORCED_PASSWORD_PATH = '/imposta-password'

/** The forced-password route, carrying where to go afterwards. */
export function forcedPasswordUrl(next: string | null): string {
  const target = safeNext(next)
  return target === DEFAULT_PATH
    ? FORCED_PASSWORD_PATH
    : `${FORCED_PASSWORD_PATH}?next=${encodeURIComponent(target)}`
}

/** Only same-app relative paths are accepted as `next` (no open redirects). */
export function safeNext(value: string | null): string {
  if (
    !value?.startsWith('/') ||
    value.startsWith('//') ||
    value.startsWith('/login') ||
    value.startsWith(FORCED_PASSWORD_PATH)
  ) {
    return DEFAULT_PATH
  }
  return value
}
