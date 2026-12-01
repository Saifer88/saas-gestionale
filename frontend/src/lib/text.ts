/**
 * Text normalisation, ports of Swift `TextNormalization`
 * (paola_gestionale/Sources/PaolaCore/ClientDraft.swift).
 */

/** Collapses every run of whitespace into one space and trims the ends. */
export function spaces(value: string): string {
  return value.split(/\s+/u).filter(Boolean).join(' ')
}

/** Comparison key: spaces collapsed, case-, diacritic- and width-insensitive. */
export function key(value: string): string {
  return spaces(value).normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('it-IT')
}

/** Phone key: {@link key} filtered to letters, digits and `+`. */
export function phone(value: string): string {
  return Array.from(key(value))
    .filter((char) => /[\p{L}\p{N}+]/u.test(char))
    .join('')
}
