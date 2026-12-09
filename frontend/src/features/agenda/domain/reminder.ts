/**
 * WhatsApp reminder text for a client's booked (or moved) appointments. Fixed Italian copy from
 * the `agenda:reminder` keys; the message is sent by the user from WhatsApp (`wa.me?text=`).
 */
import i18n from 'i18next'
import type { LocalDateTime, SessionDetail, Uuid } from '@/api/types'
import { fullName } from '@/features/clients/domain/search'
import { formatLongDay, formatTime, parseLocalDateTime } from '@/lib/dates'
import type { AgendaLookups } from '../useAgenda'

export type ReminderKind = 'new' | 'moved'

export interface ReminderItem {
  start: LocalDateTime
  /** Service or course name; empty when unknown. */
  title: string
}

function day(start: LocalDateTime): string {
  const text = formatLongDay(start)
  return text.charAt(0).toLocaleLowerCase('it-IT') + text.slice(1)
}

export function reminderMessage(
  kind: ReminderKind,
  firstName: string,
  items: ReminderItem[],
): string {
  const sorted = [...items].sort((a, b) => a.start.localeCompare(b.start))
  const greeting = firstName.trim()
    ? i18n.t('agenda:reminder.greeting', { name: firstName.trim() })
    : i18n.t('agenda:reminder.greetingNoName')
  const titles = new Set(sorted.map((item) => item.title))
  const shared = titles.size === 1 ? (sorted[0]?.title ?? '') : ''
  const what = shared ? i18n.t('agenda:reminder.of', { title: shared }) : ''
  const [first] = sorted
  if (!first) return greeting
  if (sorted.length === 1) {
    return `${greeting} ${i18n.t(`agenda:reminder.${kind}`, {
      what,
      day: day(first.start),
      time: formatTime(first.start),
    })}`
  }
  const lines = sorted.map((item) =>
    i18n.t('agenda:reminder.line', {
      day: day(item.start),
      time: formatTime(item.start),
      title: !shared && item.title ? ` · ${item.title}` : '',
    }),
  )
  return `${greeting} ${i18n.t('agenda:reminder.many', { what })}\n${lines.join('\n')}\n${i18n.t(
    'agenda:reminder.bye',
  )}`
}

/**
 * Appointments worth a reminder: planned and still to happen. Provisional ones are not
 * reminded until confirmed (PROVISIONAL → PLANNED).
 */
export function remindable(
  session: Pick<SessionDetail, 'status' | 'startDate'>,
  now: Date,
): boolean {
  const start = parseLocalDateTime(session.startDate)
  return (
    session.status === 'PLANNED' &&
    !!start &&
    start.getTime() > now.getTime()
  )
}

/** Sessions grouped per participant (a group lesson gives one reminder per client). */
export function sessionsByClient<T extends Pick<SessionDetail, 'participants'>>(
  sessions: readonly T[],
): Map<Uuid, T[]> {
  const byClient = new Map<Uuid, T[]>()
  for (const session of sessions) {
    for (const clientId of new Set(session.participants.map((p) => p.clientId))) {
      byClient.set(clientId, [...(byClient.get(clientId) ?? []), session])
    }
  }
  return byClient
}

export interface ClientReminder {
  clientId: Uuid
  name: string
  firstName: string
  phone: string
  message: string
}

function sessionTitle(session: SessionDetail, lookups: AgendaLookups): string {
  return lookups.courseName(session.courseId) || lookups.agendaServiceName(session.serviceId)
}

/** Message for one client and the sessions they take part in. */
export function clientReminder(
  kind: ReminderKind,
  clientId: Uuid,
  sessions: readonly SessionDetail[],
  lookups: AgendaLookups,
): ClientReminder {
  const client = lookups.client(clientId)
  return {
    clientId,
    name: client ? fullName(client) : lookups.clientName(clientId),
    firstName: client?.firstName ?? '',
    phone: client?.phone ?? '',
    message: reminderMessage(
      kind,
      client?.firstName ?? '',
      sessions.map((session) => ({
        start: session.startDate,
        title: sessionTitle(session, lookups),
      })),
    ),
  }
}
