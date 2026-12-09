/**
 * Contact shared to the app (Android share sheet → Web Share Target). The service worker turns
 * the shared vCard/text into `/condividi?nome=…&cognome=…&telefono=…`, the page reads it back.
 * No DOM/React here: this module is bundled into the service worker too.
 */

export const SHARE_PATH = '/condividi'
/** Field name of the shared files in the manifest `share_target`. */
export const SHARE_FILES_FIELD = 'contact'
/** A vCard is a few KB: anything bigger is not a contact. */
export const MAX_SHARED_TEXT = 64 * 1024

export interface SharedContact {
  firstName: string
  lastName: string
  phones: string[]
}

const PHONE_IN_TEXT = /(?:\+|00)?\d[\d ()./-]{6,}\d/g

function digitCount(value: string): number {
  return value.replace(/\D/g, '').length
}

function dedupe(phones: string[]): string[] {
  const seen = new Set<string>()
  return phones.filter((phone) => {
    const key = phone.replace(/[^\d+]/g, '')
    if (digitCount(phone) < 8 || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function decodeQuotedPrintable(value: string): string {
  const bytes: number[] = []
  const text = value.replace(/=\r?\n/g, '')
  for (let index = 0; index < text.length; index++) {
    const hex = text.slice(index + 1, index + 3)
    if (text[index] === '=' && /^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(parseInt(hex, 16))
      index += 2
    } else {
      bytes.push(...new TextEncoder().encode(text[index]))
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes))
}

function unescapeValue(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_, char: string) =>
    char === 'n' || char === 'N' ? ' ' : char,
  )
}

export function splitName(full: string): Pick<SharedContact, 'firstName' | 'lastName'> {
  const [first = '', ...rest] = full.trim().split(/\s+/)
  return { firstName: first, lastName: rest.join(' ') }
}

/** First contact of a vCard (2.1/3.0/4.0, folded lines, quoted-printable names, `item1.` groups). */
export function parseVCard(text: string): SharedContact | null {
  if (!/BEGIN:VCARD/i.test(text)) return null
  const card = (text.split(/END:VCARD/i)[0] ?? '').replace(/\r?\n[ \t]/g, '')
  let fullName = ''
  let structured: Pick<SharedContact, 'firstName' | 'lastName'> | null = null
  const phones: string[] = []
  for (const line of card.split(/\r?\n/)) {
    const colon = line.indexOf(':')
    if (colon < 0) continue
    const head = line.slice(0, colon)
    const params = head.split(';')
    const property = (params[0] ?? '').split('.').pop()?.toUpperCase()
    let value = line.slice(colon + 1)
    if (/ENCODING=QUOTED-PRINTABLE/i.test(head)) value = decodeQuotedPrintable(value)
    if (property === 'FN') fullName = unescapeValue(value).trim()
    else if (property === 'N') {
      const [family = '', given = ''] = value.split(';').map((part) => unescapeValue(part).trim())
      if (family || given) structured = { firstName: given, lastName: family }
    } else if (property === 'TEL') phones.push(value.replace(/^tel:/i, '').trim())
  }
  return { ...(structured ?? splitName(fullName)), phones: dedupe(phones) }
}

/** Phone numbers written in plain text (e.g. a shared message or a copied contact). */
export function phonesInText(text: string): string[] {
  return dedupe(
    (text.match(PHONE_IN_TEXT) ?? [])
      .map((phone) => phone.trim())
      .filter((phone) => !/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(phone)),
  )
}

/** Everything that was shared (vCard files first, then title/text/url): one contact. */
export function contactFromShared(texts: string[]): SharedContact {
  const contact: SharedContact = { firstName: '', lastName: '', phones: [] }
  for (const raw of texts) {
    const text = raw.slice(0, MAX_SHARED_TEXT)
    const card = parseVCard(text)
    if (card) {
      if (!contact.firstName && !contact.lastName) {
        contact.firstName = card.firstName
        contact.lastName = card.lastName
      }
      contact.phones.push(...card.phones)
    } else {
      contact.phones.push(...phonesInText(text))
    }
  }
  contact.phones = dedupe(contact.phones)
  return contact
}

export function sharedContactSearch(contact: SharedContact): string {
  const params = new URLSearchParams()
  if (contact.firstName) params.set('nome', contact.firstName)
  if (contact.lastName) params.set('cognome', contact.lastName)
  for (const phone of contact.phones) params.append('telefono', phone)
  return params.toString()
}

export function readSharedContact(params: URLSearchParams): SharedContact {
  return {
    firstName: params.get('nome')?.trim() ?? '',
    lastName: params.get('cognome')?.trim() ?? '',
    phones: dedupe(params.getAll('telefono').map((phone) => phone.trim())),
  }
}
