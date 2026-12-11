import type { Expense } from '@/api/types'
import { routes } from '@/app/router'
import { getDb } from '@/mocks/db'
import { renderRoutes, signIn } from '@/test/utils'

/** Signs in and renders the whole app at `path` (desktop = ≥ 1024px: dialogs). */
export function renderExpenses(
  path = '/spese',
  { desktop = true, touch = false }: { desktop?: boolean; touch?: boolean } = {},
) {
  globalThis.__mediaMatches = (query) =>
    (desktop && query.includes('min-width: 1024px')) || (touch && query.includes('pointer: coarse'))
  // ScrollRestoration calls it; jsdom only logs "not implemented".
  window.scrollTo = () => undefined
  signIn()
  return renderRoutes(routes, path)
}

export function mockExpense(name: string): Expense {
  const expense = getDb().expenses.find((item) => item.name === name)
  if (!expense) throw new Error(`no mock expense ${name}`)
  return expense
}
