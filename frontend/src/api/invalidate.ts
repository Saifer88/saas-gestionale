import type { QueryClient } from '@tanstack/react-query'
import { agendaKeys } from './agenda'
import { clientKeys } from './clients'
import { courseKeys } from './courses'
import { expenseKeys } from './expenses'
import { overviewKeys } from './overview'
import { packageKeys } from './packages'

/**
 * Accounting is derived (credits, balances, history): any write on sessions, packages or
 * courses can change the agenda, the package counters, the client balances and the course
 * enrollments, and the overview built from them. Refreshes all of them.
 */
export function invalidateBusinessData(queryClient: QueryClient): Promise<void> {
  return Promise.all(
    [
      agendaKeys.all,
      packageKeys.all,
      clientKeys.all,
      courseKeys.all,
      overviewKeys.all,
      expenseKeys.all,
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  ).then(() => undefined)
}
