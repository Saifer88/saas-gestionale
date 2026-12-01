/** Per-device preference (like the theme): amounts hidden across the app. */
export const PRIVACY_STORAGE_KEY = 'gestionale.hideAmounts'
/** How long a tapped masked amount stays readable. */
export const PEEK_MS = 5000
/** Stand-in for any amount while hidden: same shape as "12,00 €", no digits. */
export const AMOUNT_MASK = '•••• €'
/** Default: amounts visible. Storage failures (private mode) fall back to visible. */
export function readStoredHidden(): boolean {
  try {
    return localStorage.getItem(PRIVACY_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}
export function storeHidden(hidden: boolean): void {
  try {
    if (hidden) localStorage.setItem(PRIVACY_STORAGE_KEY, '1')
    else localStorage.removeItem(PRIVACY_STORAGE_KEY)
  } catch {
    // storage unavailable: applies to this session only
  }
}
