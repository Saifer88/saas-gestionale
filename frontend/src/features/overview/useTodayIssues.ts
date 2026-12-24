import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { agendaKeys, listSessions } from '@/api/agenda'
import { completionProblem } from '@/features/agenda/domain/completion'
import { sessionEnd } from '@/features/agenda/format'
import { usePackages } from '@/features/packages/usePackages'
import { addDays, formatLocalDateTime, toLocalDate } from '@/lib/dates'

/** Open sessions up to `to` (no lower bound: an old lesson left open still needs fixing). */
function useOpenSessions(to: string, status: 'PLANNED' | 'PROVISIONAL') {
  const filter = { to, status }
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
  const planned = useOpenSessions(day, 'PLANNED')
  const provisional = useOpenSessions(day, 'PROVISIONAL')
  const packages = usePackages()
  const sessions = [...(planned.data ?? []), ...(provisional.data ?? [])].sort((a, b) =>
    a.startDate.localeCompare(b.startDate),
  )
  const knownPackages = new Set(packages.data?.map((pkg) => pkg.id))
  const issues = sessions
    .toReversed()
    .flatMap((slot) => {
      // Closable from its start: payment and outcome can be recorded while the lesson is underway.
      const started = slot.startDate <= time
      const ended = sessionEnd(slot) <= time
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
        started
          ? t(ended ? 'today.overdue' : 'today.ongoing')
          : slot.status === 'PROVISIONAL' && t('today.confirm'),
        packages.isSuccess && incomplete && t('today.checkParticipants'),
        packages.isSuccess && problem,
      ].filter(Boolean)
      return reasons.length
        ? [
            {
              slot,
              closable: started,
              blocked: incomplete || !!problem,
              reason: reasons.join(' · '),
              /** Today or yesterday: shown by default and counted on the badge. */
              recent: slot.startDate.slice(0, 10) >= yesterday,
            },
          ]
        : []
    })
  const count =
    planned.isSuccess && provisional.isSuccess && packages.isSuccess
      ? issues.filter((issue) => issue.recent).length
      : undefined
  return { planned, provisional, sessions, issues, count }
}
