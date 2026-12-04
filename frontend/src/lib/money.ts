/**
 * Money helpers. Amounts are always integer cents (`number`), never floats.
 * Ports of Swift `Money` (paola_gestionale/Sources/PaolaCore/Money.swift).
 */

export const MONEY_PARSE_ERROR =
  'Importo non valido: usare al massimo due decimali, senza separatori delle migliaia.'

/** Thrown by {@link parseMoney}; `message` is the Swift error text (Italian). */
export class MoneyParseError extends Error {
  constructor(message: string = MONEY_PARSE_ERROR) {
    super(message)
    this.name = 'MoneyParseError'
  }
}

const formatters = new Map<string, Intl.NumberFormat>()

function formatter(locale: string, fractionDigits: 0 | 2): Intl.NumberFormat {
  const key = `${locale}:${fractionDigits}`
  let f = formatters.get(key)
  if (!f) {
    f = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
      useGrouping: 'always',
    })
    formatters.set(key, f)
  }
  return f
}

/** `125000` → `1.250,00 €` (it-IT), matching Swift `Money.format`. */
export function formatCents(cents: number, locale = 'it-IT', fractionDigits: 0 | 2 = 2): string {
  return formatter(locale, fractionDigits).format(cents / 100)
}

/**
 * Parses user input into cents, exactly like Swift `Money.parse`: one optional `,` or `.`
 * separator, at most two decimals, digits only (no thousands separators, no sign).
 */
export function parseMoney(text: string): number {
  const trimmed = text.trim()
  const parts = trimmed.split(/[.,]/)
  const [whole, decimals] = parts
  const valid =
    whole !== undefined &&
    parts.length <= 2 &&
    parts.every((part) => part.length > 0 && /^[0-9]+$/.test(part)) &&
    (decimals === undefined || decimals.length <= 2)
  if (!valid) throw new MoneyParseError()

  const digits = whole + (decimals ?? '').padEnd(2, '0')
  const cents = Number(digits)
  if (!Number.isSafeInteger(cents)) throw new MoneyParseError()
  return cents
}

/** Like {@link parseMoney} but returns `null` instead of throwing. */
export function tryParseMoney(text: string): number | null {
  try {
    return parseMoney(text)
  } catch {
    return null
  }
}

/** Cents as an editable field value: `1250` → `"12,50"` (no grouping, comma decimals). */
export function editableMoney(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  const magnitude = Math.abs(Math.trunc(cents))
  const euros = Math.floor(magnitude / 100)
  const fraction = String(magnitude % 100).padStart(2, '0')
  return `${sign}${euros},${fraction}`
}
