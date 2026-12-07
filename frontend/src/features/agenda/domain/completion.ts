/**
 * Completion pre-check (plan "Domain rules"): the backend refuses to complete a session whose
 * participant package is expired at the start or, for LESSONS, has no credit left
 * (`SessionService.enforceCompletion`), naming the client by UUID. The UI checks first with
 * the packages it already has and names the client instead of calling the API.
 */
import i18n from 'i18next'
import type { LessonPackage, LocalDateTime, SessionParticipant, Uuid } from '@/api/types'
import { isExpiredAt } from '@/features/packages/domain/status'

export function completionEffects(
  participants: readonly Pick<SessionParticipant, 'packageId'>[],
  packages: readonly LessonPackage[],
): string {
  const effects = participants.map(({ packageId }) => {
    if (!packageId) return i18n.t('agenda:completion.directEffect')
    const pkg = packages.find((p) => p.id === packageId)
    if (!pkg) return i18n.t('agenda:completion.packageEffect')
    return i18n.t(pkg.kind === 'TIME' ? 'agenda:completion.timeEffect' : 'agenda:completion.lessonEffect')
  })
  return [...new Set(effects)].join(' ')
}

/**
 * The friendly message of the first participant that cannot complete (`null` when every
 * package is fine or unknown: the server still decides).
 */
export function completionProblem(
  participants: readonly Pick<SessionParticipant, 'clientId' | 'packageId'>[],
  packages: readonly LessonPackage[],
  start: LocalDateTime,
  clientName: (id: Uuid) => string,
): string | null {
  const byPackage = new Map<Uuid, Uuid[]>()
  for (const participant of participants) {
    if (participant.packageId === null) continue
    byPackage.set(participant.packageId, [
      ...(byPackage.get(participant.packageId) ?? []),
      participant.clientId,
    ])
  }
  for (const [packageId, clients] of byPackage) {
    const pkg = packages.find((candidate) => candidate.id === packageId)
    const name = clientName(clients[0] ?? '')
    if (!pkg) continue
    if (isExpiredAt(pkg, start)) return i18n.t('agenda:completion.expired', { name })
    if (pkg.kind === 'LESSONS' && pkg.remainingCredits < clients.length) {
      return i18n.t('agenda:completion.noCredits', { name })
    }
  }
  return null
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

/** Replaces the UUIDs of a backend message with names ("… del partecipante Andrea Bruno …"). */
export function withClientNames(message: string, name: (id: Uuid) => string | undefined): string {
  return message.replace(UUID, (id) => name(id.toLowerCase()) ?? name(id) ?? id)
}
