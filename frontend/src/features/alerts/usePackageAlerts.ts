import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { agendaKeys, listSessions } from '@/api/agenda'
import type { SessionStatus } from '@/api/types'
import { usePackages } from '@/features/packages/usePackages'
import { useAlertEnabled } from './alerts'
import { packageAlerts, type PackageAlert } from './domain/packageAlerts'

const NONE: PackageAlert[] = []

function useOpenSessions(status: SessionStatus, enabled: boolean) {
  const filter = { status }
  return useQuery({
    queryKey: agendaKeys.sessionList(filter),
    queryFn: ({ signal }) => listSessions(filter, signal),
    enabled,
  })
}

/** Every open booking its package cannot cover (empty while loading or when the alert is off). */
export function usePackageAlerts(): PackageAlert[] {
  const enabled = useAlertEnabled('packageAlert')
  const packages = usePackages(enabled)
  const planned = useOpenSessions('PLANNED', enabled)
  const provisional = useOpenSessions('PROVISIONAL', enabled)
  return useMemo(
    () =>
      enabled && packages.data && planned.data && provisional.data
        ? packageAlerts([...planned.data, ...provisional.data], packages.data)
        : NONE,
    [enabled, packages.data, planned.data, provisional.data],
  )
}
