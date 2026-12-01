import { createContext } from 'react'
export interface PrivacyContextValue {
  /** True while amounts are hidden. */
  hidden: boolean
  setHidden: (hidden: boolean) => void
  toggle: () => void
}
export const PrivacyContext = createContext<PrivacyContextValue | null>(null)
