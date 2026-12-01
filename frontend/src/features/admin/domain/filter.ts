import type { AdminAccount, AdminStatusFilter, AdminStudio } from '@/api/types'
import { key } from '@/lib/text'

const matchesStatus = (status: AdminStatusFilter, active: boolean) =>
  status === 'all' || (status === 'active' ? active : !active)

const includes = (haystack: string, needle: string) => key(haystack).includes(needle)

/** Accounts matching the status and the search text (email, name or studio name). */
export function filterAccounts(
  accounts: readonly AdminAccount[],
  query: string,
  status: AdminStatusFilter,
): AdminAccount[] {
  const needle = key(query)
  return accounts.filter(
    (account) =>
      matchesStatus(status, account.active) &&
      (!needle ||
        [account.displayName, account.email, account.studioName].some((field) =>
          includes(field, needle),
        )),
  )
}

/** Studios matching the status and the search text (name). */
export function filterStudios(
  studios: readonly AdminStudio[],
  query: string,
  status: AdminStatusFilter,
): AdminStudio[] {
  const needle = key(query)
  return studios.filter(
    (studio) => matchesStatus(status, studio.active) && (!needle || includes(studio.name, needle)),
  )
}
