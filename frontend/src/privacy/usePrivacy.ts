import { useCallback, useContext } from 'react'
import { useLocale } from '@/i18n'
import { formatCents } from '@/lib/money'
import { PrivacyContext, type PrivacyContextValue } from './context'
import { AMOUNT_MASK } from './privacy'
export function usePrivacy(): PrivacyContextValue {
  const value = useContext(PrivacyContext)
  if (!value) throw new Error('usePrivacy must be used inside <PrivacyProvider>')
  return value
}
/** True while amounts are hidden. */
export function useAmountsHidden(): boolean {
  return usePrivacy().hidden
}
/**
 * For amounts that must become plain text (select options, i18n interpolations, dialog bodies):
 * the formatted amount, or the mask while hidden. Prefer `<MoneyText>` when rendering JSX.
 */
export function useAmountFormatter(): (cents: number) => string {
  const hidden = useAmountsHidden()
  const locale = useLocale()
  return useCallback(
    (cents: number) => (hidden ? AMOUNT_MASK : formatCents(cents, locale)),
    [hidden, locale],
  )
}

/**
 * Amounts in a message the user explicitly sends to a client (e.g. the WhatsApp summary of the
 * lessons to pay): always the real value, the client must read it whatever the privacy mode.
 * Never use it for text shown in the app.
 */
export function useMessageAmountFormatter(): (cents: number) => string {
  const locale = useLocale()
  return useCallback((cents: number) => formatCents(cents, locale), [locale])
}
