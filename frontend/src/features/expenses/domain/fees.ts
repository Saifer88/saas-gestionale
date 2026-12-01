/** Prefix of the `sourceKey` of automatic fee expenses (Swift `Expense.feeSourceKeyPrefix`). */
export const FEE_SOURCE_KEY_PREFIX = 'expense:fee:'

/**
 * True for an automatic card/Stripe fee (Swift `Expense.isAutomaticFee`): it is read-only and
 * goes away only by editing or deleting the payment that generated it.
 */
export function isAutomaticFee(expense: { sourceKey: string }): boolean {
  return expense.sourceKey.toLowerCase().startsWith(FEE_SOURCE_KEY_PREFIX)
}
