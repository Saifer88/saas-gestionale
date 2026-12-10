import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { agendaKeys, listSessions } from '@/api/agenda'
import { completionProblem } from '@/features/agenda/domain/completion'
import { sessionEnd } from '@/features/agenda/format'
import { usePackages } from '@/features/packages/usePackages'
import { addDays, formatLocalDateTime, toLocalDate } from '@/lib/dates'

function useOpenSessions(from: string, to: string, status: 'PLANNED' | 'PROVISIONAL') {
  const filter = { from, to, status }
  return useQuery({
    queryKey: agendaKeys.sessionList(filter),
    queryFn: ({ signal }) => listSessions(filter, signal),
  })
}

export function useTodayIssues(now: Date, clientName: (id: string) => string = (id) => id) {
  const { t } = useTranslation('overview')
  const day = toLocalDate(now)
  const yesterday = toLocalDate(addDays(now, -1))
  const time = formatLocalDateTime(now)
  const planned = useOpenSessions(yesterday, day, 'PLANNED')
  const provisional = useOpenSessions(yesterday, day, 'PROVISIONAL')
  const packages = usePackages()
  const sessions = [...(planned.data ?? []), ...(provisional.data ?? [])].sort((a, b) =>
    a.startDate.localeCompare(b.startDate),
  )
  const knownPackages = new Set(packages.data?.map((pkg) => pkg.id))
  const issues = sessions
    .slice()
    .reverse()
    .flatMap((slot) => {
      const overdue = sessionEnd(slot) <= time
      const incomplete = slot.participants.some(
        (p) => p.packageId !== null && !knownPackages.has(p.packageId),
      )
      const problem = completionProblem(
        slot.participants,
        packages.data ?? [],
        slot.startDate,
        clientName,
      )
      const reasons = [
        overdue ? t('today.overdue') : slot.status === 'PROVISIONAL' && t('today.confirm'),
        packages.isSuccess && incomplete && t('today.checkParticipants'),
        packages.isSuccess && problem,
      ].filter(Boolean)
      return reasons.length
        ? [{ slot, overdue, blocked: incomplete || !!problem, reason: reasons.join(' · ') }]
        : []
    })
  const count =
    planned.isSuccess && provisional.isSuccess && packages.isSuccess ? issues.length : undefined
  return { planned, provisional, sessions, issues, count }
}
