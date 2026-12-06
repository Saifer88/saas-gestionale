import { http, HttpResponse } from 'msw'
import type { Expense, ExpenseDraft, ExpenseKind } from '@/api/types'
import { parseLocalDateTime } from '@/lib/dates'
import { getDb, mutateDb } from '../db'
import { isAutomaticFee } from '@/features/expenses/domain/fees'
import { receiptExpenses } from '../receiptExpenses'
import {
  API,
  apiError,
  isBlank,
  jsonBody,
  latency,
  noContent,
  NOT_BLANK,
  NOT_NULL,
  notFound,
  requireAuth,
  uuid,
  validationError,
} from './utils'

const NOT_FOUND = 'Spesa non trovata'
const KINDS: ExpenseKind[] = ['ONE_TIME', 'RECURRING']

function validate(prefix: string, draft: Partial<ExpenseDraft>) {
  const amount = draft.amountCents
  return validationError(prefix, {
    name: isBlank(draft.name) ? NOT_BLANK : undefined,
    date:
      draft.date == null
        ? NOT_NULL
        : parseLocalDateTime(draft.date)
          ? undefined
          : 'must be a valid date-time',
    amountCents:
      typeof amount === 'number' && Number.isInteger(amount) && amount < 0
        ? 'must be greater than or equal to 0'
        : undefined,
    kind: draft.kind == null || !KINDS.includes(draft.kind) ? NOT_NULL : undefined,
    endDate:
      draft.endDate == null || /^\d{4}-\d{2}-\d{2}$/.test(draft.endDate)
        ? undefined
        : 'must be a valid date',
    taxPayment:
      draft.taxPayment &&
      (draft.kind !== 'ONE_TIME' || draft.personal === true)
        ? 'must be a one-time non-personal expense'
        : undefined,
  })
}

function toExpense(id: string, draft: Partial<ExpenseDraft>): Expense {
  return {
    id,
    name: String(draft.name).trim(),
    date: String(draft.date),
    amountCents: typeof draft.amountCents === 'number' ? Math.trunc(draft.amountCents) : 0,
    kind: draft.kind ?? 'ONE_TIME',
    sourceKey: draft.sourceKey ?? '',
    personal: draft.personal ?? false,
    taxPayment: draft.taxPayment ?? false,
    endDate: draft.kind === 'RECURRING' ? (draft.endDate ?? null) : null,
  }
}

const reserved = () =>
  apiError(400, 'Bad Request', 'sourceKey riservata alle commissioni automatiche.')
const readOnly = () =>
  apiError(409, 'Conflict', 'Le commissioni automatiche non sono modificabili.')

const newestFirst = (a: Expense, b: Expense) => b.date.localeCompare(a.date)

export const expenseHandlers = [
  http.get(`${API}/expenses`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const params = new URL(request.url).searchParams
    const from = params.get('from')
    const to = params.get('to')
    const list = receiptExpenses(getDb())
      .filter((expense) => {
        const day = expense.date.slice(0, 10)
        return (!from || day >= from) && (!to || day <= to)
      })
      .sort(newestFirst)
    return HttpResponse.json(list)
  }),

  http.get(`${API}/expenses/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const expense = receiptExpenses(getDb()).find((e) => e.id === params.id)
    return expense ? HttpResponse.json(expense) : notFound(NOT_FOUND)
  }),

  http.post(`${API}/expenses`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<ExpenseDraft>(request)
    const invalid = validate('create.draft', draft)
    if (invalid) return invalid
    if (isAutomaticFee({ sourceKey: draft.sourceKey ?? '' })) return reserved()
    const expense = toExpense(uuid(), draft)
    mutateDb((db) => db.expenses.push(expense))
    return HttpResponse.json(expense, { status: 201 })
  }),

  http.put(`${API}/expenses/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const draft = await jsonBody<ExpenseDraft>(request)
    const invalid = validate('update.draft', draft)
    if (invalid) return invalid
    const db = getDb()
    const visible = receiptExpenses(db).find((e) => e.id === params.id)
    if (!visible) return notFound(NOT_FOUND)
    if (isAutomaticFee(visible)) return readOnly()
    if (isAutomaticFee({ sourceKey: draft.sourceKey ?? '' })) return reserved()
    const index = db.expenses.findIndex((e) => e.id === params.id)
    if (index < 0) return notFound(NOT_FOUND)
    const updated = toExpense(String(params.id), draft)
    mutateDb((state) => {
      state.expenses[index] = updated
    })
    return HttpResponse.json(updated)
  }),

  http.delete(`${API}/expenses/:id`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const expense = receiptExpenses(getDb()).find((e) => e.id === params.id)
    if (!expense) return notFound(NOT_FOUND)
    // Automatic fees are read-only (Swift `deleteExpense`).
    if (isAutomaticFee(expense)) return readOnly()
    mutateDb((db) => {
      db.expenses = db.expenses.filter((e) => e.id !== expense.id)
    })
    return noContent()
  }),
]
