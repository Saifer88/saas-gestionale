import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createExpense,
  deleteExpense,
  expenseKeys,
  listExpenses,
  updateExpense,
} from '@/api/expenses'
import type { Expense, ExpenseDraft, Uuid } from '@/api/types'
import { overviewKeys } from '@/api/overview'

/** All expenses (no range): totals and sections are derived client-side. */
const listKey = expenseKeys.list()

export function useExpenses() {
  return useQuery({
    queryKey: listKey,
    queryFn: ({ signal }) => listExpenses({}, signal),
  })
}

/** The draft that re-creates `expense` as it is (undo after delete). */
export function expenseToDraft(expense: Expense): ExpenseDraft {
  return {
    name: expense.name,
    date: expense.date,
    amountCents: expense.amountCents,
    kind: expense.kind,
    sourceKey: expense.sourceKey,
    personal: expense.personal,
    taxPayment: expense.taxPayment,
    endDate: expense.endDate,
  }
}

/** `POST /api/expenses` (id `null`) or `PUT /api/expenses/{id}`; refreshes the list. */
export function useSaveExpense() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, draft }: { id: Uuid | null; draft: ExpenseDraft }) =>
      id ? updateExpense(id, draft) : createExpense(draft),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: expenseKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: overviewKeys.all }),
      ])
    },
  })
}

/**
 * `DELETE /api/expenses/{id}` (physical delete). The row leaves the list at once
 * (optimistic) and comes back if the request fails.
 */
export function useDeleteExpense() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (expense: Expense) => deleteExpense(expense.id),
    onMutate: async (expense) => {
      await queryClient.cancelQueries({ queryKey: listKey })
      const previous = queryClient.getQueryData<Expense[]>(listKey)
      queryClient.setQueryData<Expense[]>(listKey, (list) =>
        list?.filter((item) => item.id !== expense.id),
      )
      return { previous }
    },
    onError: (_error, _expense, context) => {
      if (context?.previous) queryClient.setQueryData(listKey, context.previous)
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: expenseKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: overviewKeys.all }),
      ])
    },
  })
}
