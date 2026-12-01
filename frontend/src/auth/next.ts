import { DEFAULT_PATH } from '@/app/sections'

/** Only same-app relative paths are accepted as `next` (no open redirects). */
export function safeNext(value: string | null): string {
  if (!value?.startsWith('/') || value.startsWith('//') || value.startsWith('/login')) {
    return DEFAULT_PATH
  }
  return value
}
