import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  adminKeys,
  createAdminAccount,
  createAdminStudio,
  deactivateAdminAccount,
  deactivateAdminStudio,
  listAdminAccounts,
  listAdminStudios,
  reactivateAdminAccount,
  reactivateAdminStudio,
  resetAdminAccountPassword,
  updateAdminAccount,
  updateAdminStudio,
} from '@/api/admin'
import type {
  AdminAccount,
  AdminAccountCreate,
  AdminAccountCreated,
  AdminAccountUpdate,
  AdminStudio,
  AdminStudioDraft,
  TemporaryPassword,
  Uuid,
} from '@/api/types'

/**
 * Every account and every studio (`status=all`): the page filters client-side, so the status
 * filter and the search are instant, and the account editor reuses the studios for its select.
 */
export function useAdminAccounts() {
  return useQuery({
    queryKey: adminKeys.accountList({ status: 'all' }),
    queryFn: ({ signal }) => listAdminAccounts({ status: 'all' }, signal),
  })
}

export function useAdminStudios() {
  return useQuery({
    queryKey: adminKeys.studioList('all'),
    queryFn: ({ signal }) => listAdminStudios('all', signal),
  })
}

/** Any admin write can change both lists (studio counters, account studio names). */
function useRefresh() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: adminKeys.all })
}

interface SaveAccountInput {
  /** `null` creates. */
  id: Uuid | null
  create: AdminAccountCreate
  update: AdminAccountUpdate
}

/**
 * Creates or updates an account. A creation returns the one-time temporary password:
 * `gcTime: 0` drops the mutation (and so the secret) from the cache as soon as it is unobserved.
 */
export function useSaveAccount() {
  const refresh = useRefresh()
  return useMutation({
    gcTime: 0,
    mutationFn: ({
      id,
      create,
      update,
    }: SaveAccountInput): Promise<AdminAccount | AdminAccountCreated> =>
      id ? updateAdminAccount(id, update) : createAdminAccount(create),
    onSettled: refresh,
  })
}

export function useDeactivateAccount() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (account: AdminAccount) => deactivateAdminAccount(account.id),
    onSettled: refresh,
  })
}

export function useReactivateAccount() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (account: AdminAccount) => reactivateAdminAccount(account.id),
    onSettled: refresh,
  })
}

/** Returns the temporary password (shown once): not kept in the cache, see {@link useSaveAccount}. */
export function useResetPassword() {
  const refresh = useRefresh()
  return useMutation({
    gcTime: 0,
    mutationFn: (account: AdminAccount): Promise<TemporaryPassword> =>
      resetAdminAccountPassword(account.id),
    onSettled: refresh,
  })
}

interface SaveStudioInput {
  /** `null` creates. */
  id: Uuid | null
  draft: AdminStudioDraft
}

export function useSaveStudio() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, draft }: SaveStudioInput): Promise<AdminStudio> =>
      id ? updateAdminStudio(id, draft) : createAdminStudio(draft),
    onSettled: refresh,
  })
}

export function useDeactivateStudio() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (studio: AdminStudio) => deactivateAdminStudio(studio.id),
    onSettled: refresh,
  })
}

export function useReactivateStudio() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (studio: AdminStudio) => reactivateAdminStudio(studio.id),
    onSettled: refresh,
  })
}

/** `true` when a saved-account result is a creation (carries the temporary password). */
export function isCreated(
  result: AdminAccount | AdminAccountCreated,
): result is AdminAccountCreated {
  return 'temporaryPassword' in result
}
