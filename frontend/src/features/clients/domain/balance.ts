export type BalanceKind = 'due' | 'credit' | 'even'

/** Swift `BusinessFormatting.balanceTitle`: positive = owed by the client. */
export function balanceKind(cents: number): BalanceKind {
  return cents > 0 ? 'due' : cents < 0 ? 'credit' : 'even'
}
