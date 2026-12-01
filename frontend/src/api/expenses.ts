import { apiFetch } from './http'
import type { Expense, ExpenseDraft, LocalDate, Uuid } from './types'

export interface ExpenseRange {
  /** First day, inclusive. */
  from?: LocalDate
  /** Last day, inclusive. */
  to?: LocalDate
}

export const expenseKeys = {
  all: ['expenses'] as const,
  lists: () => [...expenseKeys.all, 'list'] as const,
  list: (range: ExpenseRange = {}) => [...expenseKeys.lists(), range] as const,
  detail: (id: Uuid) => [...expenseKeys.all, 'detail', id] as const,
}

/** `GET /api/expenses?from&to` — newest first. */
export function listExpenses(range: ExpenseRange = {}, signal?: AbortSignal): Promise<Expense[]> {
  return apiFetch<Expense[]>('/expenses', { query: { from: range.from, to: range.to }, signal })
}

/** `GET /api/expenses/{id}`. */
export function getExpense(id: Uuid, signal?: AbortSignal): Promise<Expense> {
  return apiFetch<Expense>(`/expenses/${encodeURIComponent(id)}`, { signal })
}

/** `POST /api/expenses` → 201. */
export function createExpense(draft: ExpenseDraft): Promise<Expense> {
  return apiFetch<Expense>('/expenses', { method: 'POST', body: draft })
}

/** `PUT /api/expenses/{id}` — re-send the existing `sourceKey`. */
export function updateExpense(id: Uuid, draft: ExpenseDraft): Promise<Expense> {
  return apiFetch<Expense>(`/expenses/${encodeURIComponent(id)}`, { method: 'PUT', body: draft })
}

/** `DELETE /api/expenses/{id}` → 204 (physical delete). */
export function deleteExpense(id: Uuid): Promise<void> {
  return apiFetch<undefined>(`/expenses/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
