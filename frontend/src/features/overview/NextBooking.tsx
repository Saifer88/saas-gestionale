import { useQueries, useQuery } from '@tanstack/react-query'
import { CalendarPlus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { agendaKeys, getFreeSlots, listSessions } from '@/api/agenda'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { proposeAppointment } from '@/features/agenda/domain/proposal'
import {
  PREVIOUS_SERVICE_PARAM,
  useBusySlots,
  type AgendaLookups,
} from '@/features/agenda/useAgenda'
import { useAgendaPreferences } from '@/features/agenda/useAgendaPreferences'
import { useClient } from '@/features/clients/useClients'
import { usePackages } from '@/features/packages/usePackages'
import { useServices } from '@/features/services/useServices'
import { useLocale } from '@/i18n'
import { addDays, formatLocalDateTime, formatTime, toLocalDate } from '@/lib/dates'

interface Person {
  id: string
  name: string
  service: string | null
}

export function NextBooking({ now, lookups }: { now: Date; lookups: AgendaLookups }) {
  const { t } = useTranslation(['overview', 'common'])
  const [person, setPerson] = useState<Person | null>(null)
  const people = new Map<string, Person>()
  const time = formatLocalDateTime(now)
  const today = toLocalDate(now)
  const filter = { from: today }
  const agenda = useQuery({
    queryKey: agendaKeys.sessionList(filter),
    queryFn: ({ signal }) => listSessions(filter, signal),
  })
  const booked = new Set<string>()
  // The list is newest first: future bookings are seen before today's attendees.
  for (const slot of agenda.data ?? []) {
    if (slot.startDate > time) {
      if (slot.status === 'PLANNED' || slot.status === 'PROVISIONAL')
        for (const p of slot.participants) booked.add(p.clientId)
      continue
    }
    if (
      slot.status === 'NO_SHOW' ||
      slot.status === 'CANCELLED' ||
      !slot.startDate.startsWith(today)
    )
      continue
    for (const { clientId: id } of slot.participants) {
      if (!booked.has(id) && !people.has(id))
        people.set(id, { id, name: lookups.clientName(id), service: slot.serviceId })
    }
  }
  return (
    <section aria-labelledby="next-booking" className="rounded-2xl border bg-card p-4 sm:p-6">
      <h2 id="next-booking" className="font-semibold">
        {t('today.booking.title')}
      </h2>
      {agenda.isError ? (
        <Button variant="link" onClick={() => void agenda.refetch()}>
          {t('today.booking.retry')}
        </Button>
      ) : agenda.isPending ? (
        <p role="status">{t('common:status.loading')}</p>
      ) : people.size ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {[...people.values()].map((item) => (
            <Button key={item.id} variant="outline" onClick={() => setPerson(item)}>
              <CalendarPlus aria-hidden="true" />
              {item.name}
            </Button>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">{t('today.booking.empty')}</p>
      )}
      {person && people.has(person.id) && (
        <BookingSteps person={person} now={now} onClose={() => setPerson(null)} />
      )}
    </section>
  )
}

function BookingSteps({
  person,
  now,
  onClose,
}: {
  person: Person
  now: Date
  onClose: () => void
}) {
  const { t } = useTranslation(['overview', 'common'])
  const locale = useLocale()
  const preferences = useAgendaPreferences()
  const [day, setDay] = useState<Date | null>(null)
  const [lastDay, setLastDay] = useState<string | null>(null)
  const weekday = (date: Date) =>
    `${date.getDate()} ${date.toLocaleDateString(locale, { weekday: 'long' })}`
  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={t(day ? 'today.booking.chooseTime' : 'today.booking.chooseDay')}
      description={t('today.booking.step', { step: day ? 2 : 1, person: person.name })}
      footer={
        day && (
          <Button variant="outline" onClick={() => setDay(null)}>
            {t('today.booking.changeDay')}
          </Button>
        )
      }
    >
      {day ? (
        <>
          <p tabIndex={-1} ref={focusStep} className="mb-3 font-semibold">
            {weekday(day)}
          </p>
          <BookingTimes person={person} day={day} now={now} />
        </>
      ) : preferences.isError ? (
        <Button variant="link" onClick={() => void preferences.refetch()}>
          {t('today.booking.retry')}
        </Button>
      ) : !preferences.data ? (
        <p role="status">{t('common:status.loading')}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Array.from({ length: 7 }, (_, index) => addDays(now, index + 2))
            .filter((date) => preferences.data.showWeekends || ![0, 6].includes(date.getDay()))
            .map((date) => (
              <Button
                key={toLocalDate(date)}
                variant="outline"
                ref={lastDay === toLocalDate(date) ? focusStep : undefined}
                onClick={() => {
                  setLastDay(toLocalDate(date))
                  setDay(date)
                }}
              >
                {weekday(date)}
              </Button>
            ))}
        </div>
      )}
    </ResponsiveSheet>
  )
}

function focusStep(node: HTMLElement | null) {
  node?.focus()
}

function BookingTimes({ person, day, now }: { person: Person; day: Date; now: Date }) {
  const { t } = useTranslation(['overview', 'common'])
  const client = useClient(person.id)
  const services = useServices()
  const packages = usePackages()
  const calendar = useBusySlots([addDays(day, -1), day])
  const date = toLocalDate(day)
  const proposeAt = (presetStart: string) =>
    client.data &&
    services.data &&
    packages.data &&
    proposeAppointment({
      client: client.data,
      services: services.data,
      packages: packages.data,
      busy: [],
      now,
      presetStart,
      fallbackServiceId: person.service,
    })
  // An imported package can expire during the chosen day, changing the proposed service duration.
  const durations = [
    ...new Set(
      [proposeAt(`${date}T00:00:00`), proposeAt(`${date}T23:59:59`)].flatMap((p) =>
        p?.serviceId ? [p.durationMinutes] : [],
      ),
    ),
  ]
  const free = useQueries({
    queries: durations.map((duration) => ({
      queryKey: agendaKeys.freeSlots(date, duration),
      queryFn: ({ signal }: { signal: AbortSignal }) => getFreeSlots(date, duration, signal),
      enabled: !client.data?.archived,
    })),
  })
  const failed = [client, services, packages, ...calendar.queries, ...free].filter((q) => q.isError)
  if (failed.length)
    return (
      <Button variant="link" onClick={() => failed.forEach((q) => void q.refetch())}>
        {t('today.booking.retry')}
      </Button>
    )
  if (client.data?.archived || (client.data && packages.data && services.data && !durations.length))
    return <p role="status">{t('today.booking.notBookable')}</p>
  if (!durations.length || calendar.isPending || free.some((q) => !q.data))
    return <p role="status">{t('common:status.loading')}</p>
  const times = free
    .flatMap((result, index) =>
      (result.data ?? []).filter(
        (time) =>
          (durations.length === 1 || proposeAt(time.start)?.durationMinutes === durations[index]) &&
          !calendar.slots.some(
            (slot) =>
              slot.status !== 'NO_SHOW' &&
              slot.status !== 'CANCELLED' &&
              slot.start < time.end &&
              slot.end > time.start,
          ),
      ),
    )
    .sort((a, b) => a.start.localeCompare(b.start))
  if (!times.length) return <p role="status">{t('today.booking.noTimes')}</p>
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {times.map((time) => {
        const params = new URLSearchParams({
          vista: 'giorno',
          data: date,
          appuntamento: 'new',
          cliente: person.id,
          inizio: time.start,
        })
        if (person.service) params.set(PREVIOUS_SERVICE_PARAM, person.service)
        return (
          <Button asChild key={time.start} variant="outline">
            <Link to={`/agenda?${params}`}>{formatTime(time.start)}</Link>
          </Button>
        )
      })}
    </div>
  )
}
