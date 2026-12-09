import { splitName, type SharedContact } from './sharedContact'

/** Italian prefix assumed for numbers saved without an international prefix. */
const DEFAULT_COUNTRY_CODE = '39'

/**
 * WhatsApp "click to chat" link (`https://wa.me/<digits>`). Accepts `+39…`, `0039…` or a
 * national number (Italian prefix added). `null` when there are not enough digits.
 */
export function whatsappUrl(phone: string): string | null {
  const trimmed = phone.trim()
  let digits = trimmed.replace(/\D/g, '')
  if (trimmed.startsWith('+')) {
    // already international
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2)
  } else {
    digits = DEFAULT_COUNTRY_CODE + digits
  }
  return digits.length >= 8 ? `https://wa.me/${digits}` : null
}

/** Chat link with a prefilled message (the user still presses Send in WhatsApp). */
export function whatsappMessageUrl(phone: string, text: string): string | null {
  const url = whatsappUrl(phone)
  return url && `${url}?text=${encodeURIComponent(text)}`
}

interface PickedContact {
  name?: string[]
  tel?: string[]
}
interface ContactsManager {
  select(properties: ['name', 'tel'], options: { multiple: boolean }): Promise<PickedContact[]>
}

/** Contact Picker API (Chrome on Android); `null` where the browser does not offer it. */
export function contactPicker(): ContactsManager | null {
  const contacts = (navigator as Navigator & { contacts?: ContactsManager }).contacts
  return contacts && typeof contacts.select === 'function' ? contacts : null
}

/** Contact chosen from the device address book: name split in first/last, numbers deduplicated. */
export async function pickContact(picker: ContactsManager): Promise<SharedContact | null> {
  const [contact] = await picker.select(['name', 'tel'], { multiple: false })
  if (!contact) return null
  return {
    ...splitName(contact.name?.[0] ?? ''),
    phones: [...new Set((contact.tel ?? []).map((tel) => tel.trim()).filter(Boolean))],
  }
}

/** iPhone/iPad (iPadOS reports itself as a Mac with touch). */
export function isAppleMobile(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
  )
}

export function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent)
}
