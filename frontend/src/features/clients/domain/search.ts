/**
 * Client list filter and search: port of Swift `ClientFilter` / `ClientSearch.matches`
 * (paola_gestionale/Sources/PaolaCore/ClientSearch.swift).
 */
import { key, phone, spaces } from '@/lib/text'

export const CLIENT_FILTERS = ['active', 'archived', 'all'] as const
export type ClientFilter = (typeof CLIENT_FILTERS)[number]

export function isClientFilter(value: unknown): value is ClientFilter {
  return typeof value === 'string' && (CLIENT_FILTERS as readonly string[]).includes(value)
}

/** The fields the search looks at (a `ClientSummary` or `ClientDetail`). */
export interface SearchableClient {
  firstName: string
  lastName: string
  email: string
  phone: string
  archived: boolean
}

/** Swift `Client.fullName`: first and last name with whitespace collapsed. */
export function fullName(client: Pick<SearchableClient, 'firstName' | 'lastName'>): string {
  return spaces(`${client.firstName} ${client.lastName}`)
}

/**
 * The full name, or with the first name(s) cut to initials when it is longer than `max`
 * characters: "Maria Grazia Esposito" → "M. G. Esposito". For tight rows (agenda cards).
 */
export function compactName(
  client: Pick<SearchableClient, 'firstName' | 'lastName'>,
  max = 18,
): string {
  const full = fullName(client)
  const last = spaces(client.lastName)
  if (full.length <= max || !last) return full
  const initials = spaces(client.firstName)
    .split(' ')
    .filter(Boolean)
    .map((word) => `${word.charAt(0).toLocaleUpperCase('it')}.`)
  return [...initials, last].join(' ')
}

const PHONE_TOKEN = /^[\p{N}+()\-./]+$/u

/**
 * `true` when the client passes the filter and every query token is found in
 * "fullName email phone" (case/diacritic-insensitive). A numeric token (digits and `+()-./`)
 * also matches the phone digits, so `33312` finds `+39 333 123…`.
 */
export function matchesClient(
  client: SearchableClient,
  query: string,
  filter: ClientFilter,
): boolean {
  if (filter === 'active' && client.archived) return false
  if (filter === 'archived' && !client.archived) return false

  const tokens = key(query).split(' ').filter(Boolean)
  const text = key(`${fullName(client)} ${client.email} ${client.phone}`)
  const phoneKey = phone(client.phone)
  return tokens.every((token) => {
    if (text.includes(token)) return true
    if (!/\p{N}/u.test(token) || !PHONE_TOKEN.test(token)) return false
    return phoneKey.includes(phone(token))
  })
}
