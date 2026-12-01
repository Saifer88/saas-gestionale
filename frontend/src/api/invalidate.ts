import type { QueryClient } from '@tanstack/react-query'
import { agendaKeys } from './agenda'
import { clientKeys } from './clients'
import { courseKeys } from './courses'
import { packageKeys } from './packages'

/**
 * Accounting is derived (credits, balances, history): any write on sessions, packages or
 * courses can change the agenda, the package counters, the client balances and the course
 * enrollments. Refreshes all of them.
 */
export function invalidateBusinessData(queryClient: QueryClient): Promise<void> {
  return Promise.all(
    [agendaKeys.all, packageKeys.all, clientKeys.all, courseKeys.all].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  ).then(() => undefined)
}
