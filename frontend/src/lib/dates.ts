/**
 * Wire dates of the backend, always handled as *local* time (no zone):
 * - `LocalDate`      → `YYYY-MM-DD`
 * - `LocalDateTime`  → `YYYY-MM-DDTHH:mm:ss` (fractional seconds tolerated on input)
 */
import { format as formatFns, isValid } from 'date-fns'
import { it } from 'date-fns/locale'
import type { Locale } from 'date-fns'

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$/

const dateFnsLocales: Record<string, Locale> = { it, 'it-IT': it }

function localeFor(locale: string): Locale {
  return dateFnsLocales[locale] ?? dateFnsLocales[locale.split('-')[0] ?? ''] ?? it
}

function build(y: number, m: number, d: number, h = 0, min = 0, s = 0, ms = 0): Date | null {
  const date = new Date(y, m - 1, d, h, min, s, ms)
  const sameDay = date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
  return sameDay && isValid(date) ? date : null
}

/** `"2025-03-12"` → local Date at midnight, or `null` when malformed/impossible. */
export function parseLocalDate(value: string | null | undefined): Date | null {
  const match = value ? LOCAL_DATE.exec(value) : null
  if (!match) return null
  const [, y, m, d] = match
  return build(Number(y), Number(m), Number(d))
}

/** `"2025-03-12T09:30:00"` → local Date, or `null`. Accepts a bare `LocalDate` too. */
export function parseLocalDateTime(value: string | null | undefined): Date | null {
  if (!value) return null
  const match = LOCAL_DATE_TIME.exec(value)
  if (!match) return parseLocalDate(value)
  const [, y, mo, d, h, mi, s, frac] = match
  const ms = frac ? Number(frac.padEnd(3, '0').slice(0, 3)) : 0
  return build(Number(y), Number(mo), Number(d), Number(h), Number(mi), Number(s ?? 0), ms)
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0')

/** Local Date → `"YYYY-MM-DD"`. */
export function toLocalDate(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Local Date → `"YYYY-MM-DDTHH:mm:ss"`. */
export function formatLocalDateTime(date: Date): string {
  return `${toLocalDate(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/** A date-only value (`"YYYY-MM-DD"` or Date) as the start of that day: `"YYYY-MM-DDT00:00:00"`. */
export function toLocalDateTime(dateOnly: string | Date): string {
  const date = typeof dateOnly === 'string' ? parseLocalDate(dateOnly) : dateOnly
  if (!date) throw new RangeError(`Invalid LocalDate: ${String(dateOnly)}`)
  return `${toLocalDate(date)}T00:00:00`
}

/** Today as `"YYYY-MM-DD"` (local). */
export function todayLocalDate(now: Date = new Date()): string {
  return toLocalDate(now)
}

function asDate(value: string | Date): Date | null {
  return typeof value === 'string' ? parseLocalDateTime(value) : value
}

/** `"12 marzo 2025"` (Swift `dateStyle .long` in it_IT). Empty string for invalid input. */
export function formatDay(value: string | Date, locale = 'it-IT'): string {
  const date = asDate(value)
  return date ? formatFns(date, 'd MMMM yyyy', { locale: localeFor(locale) }) : ''
}

/** `"12 mar 2025, 09:30"`. Empty string for invalid input. */
export function formatDateTime(value: string | Date, locale = 'it-IT'): string {
  const date = asDate(value)
  return date ? formatFns(date, 'd MMM yyyy, HH:mm', { locale: localeFor(locale) }) : ''
}

/** `"marzo 2025"`. */
export function formatMonth(value: string | Date, locale = 'it-IT'): string {
  const date = asDate(value)
  return date ? formatFns(date, 'LLLL yyyy', { locale: localeFor(locale) }) : ''
}

// ---- Calendar helpers (local time, DST-safe: built from Y/M/D, never by adding ms) ----

/** `date` moved by `days` calendar days, same wall-clock time. */
export function addDays(date: Date, days: number): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  )
}

/** Midnight of the day of `date`. */
export function startOfDayLocal(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

/** Midnight of the Monday of the ISO week containing `date` (backend `with(DayOfWeek.MONDAY)`). */
export function startOfWeekMonday(date: Date): Date {
  const offset = (date.getDay() + 6) % 7
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset)
}

/** The 7 days (midnight) Monday → Sunday of the week containing `date`. */
export function weekDays(date: Date): Date[] {
  const monday = startOfWeekMonday(date)
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
}

/**
 * `date` moved by `months` months, clamped to the last day of the target month like Swift
 * `Calendar.date(byAdding: .month)` (31 Jan + 1 → 28/29 Feb).
 */
export function addMonthsLocal(date: Date, months: number): Date {
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  return new Date(
    target.getFullYear(),
    target.getMonth(),
    Math.min(date.getDate(), lastDay),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  )
}

function capitalize(text: string, locale: string): string {
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)
}

/** `"09:30"` from a Date or a `LocalDateTime`. Empty string for invalid input. */
export function formatTime(value: string | Date): string {
  const date = asDate(value)
  return date ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : ''
}

/** `"Mercoledì 9"` (Swift quick-day chips). */
export function formatWeekdayDay(value: string | Date, locale = 'it-IT'): string {
  const date = asDate(value)
  return date ? capitalize(formatFns(date, 'EEEE d', { locale: localeFor(locale) }), locale) : ''
}

/** `"Mercoledì 12 marzo"` (Agenda date title). */
export function formatLongDay(value: string | Date, locale = 'it-IT'): string {
  const date = asDate(value)
  return date
    ? capitalize(formatFns(date, 'EEEE d MMMM', { locale: localeFor(locale) }), locale)
    : ''
}

const TIME = /^(\d{2}):(\d{2})(?::(\d{2}))?$/

/** `"HH:mm"` or `"HH:mm:ss"` → minutes since midnight, `null` when malformed. */
export function parseTime(value: string | null | undefined): number | null {
  const match = value ? TIME.exec(value) : null
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  const seconds = Number(match[3] ?? 0)
  if (hours > 23 || minutes > 59 || seconds > 59) return null
  return hours * 60 + minutes
}

/**
 * A day (`"YYYY-MM-DD"` or Date) at `"HH:mm"` → `"YYYY-MM-DDTHH:mm:00"`; `null` when either
 * part is invalid.
 */
export function combineDateTime(day: string | Date, time: string): string | null {
  const date = typeof day === 'string' ? parseLocalDateTime(day) : day
  const minutes = parseTime(time)
  if (!date || minutes === null) return null
  return `${toLocalDate(date)}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`
}

/**
 * Last second of a day: `"YYYY-MM-DDT23:59:59"`. Package expiry is sent this way so the Swift
 * inclusive "Ultimo giorno utilizzabile" holds against the backend `expiresOn < sessionStart`.
 */
export function endOfDayLocalDateTime(day: string | Date): string {
  const date = typeof day === 'string' ? parseLocalDateTime(day) : day
  if (!date) throw new RangeError(`Invalid LocalDate: ${String(day)}`)
  return `${toLocalDate(date)}T23:59:59`
}
