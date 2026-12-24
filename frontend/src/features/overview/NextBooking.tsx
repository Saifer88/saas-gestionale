import { useQueries, useQuery } from '@tanstack/react-query'
import { CalendarPlus, Check, Loader2, Pencil } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { agendaKeys, getFreeSlots, listSessions } from '@/api/agenda'
import type { SessionDraft } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { proposedDraft } from '@/features/agenda/domain/draft'
import { proposeAppointment } from '@/features/agenda/domain/proposal'
import { CompactPackageBadge } from '@/features/agenda/SessionCard'
import { SessionDraftEditor } from '@/features/agenda/SessionEditor'
import {
  useAgendaErrorMessage,
  useBusySlots,
  useSaveSessionBatch,
  type AgendaLookups,
} from '@/features/agenda/useAgenda'
import { useAgendaPreferences } from '@/features/agenda/useAgendaPreferences'
import { useClient } from '@/features/clients/useClients'
import { usePackages } from '@/features/packages/usePackages'
import { useServices } from '@/features/services/useServices'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import {
  addDays,
  formatLocalDateTime,
  formatLongDay,
  formatTime,
  parseLocalDate,
  toLocalDate,
} from '@/lib/dates'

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
  if (!agenda.isError && (agenda.isPending || !people.size)) return null
  return (
    <section aria-labelledby="next-booking" className="rounded-2xl border bg-card p-4 sm:p-6">
      <h2 id="next-booking" className="font-semibold">
        {t('today.booking.title')}
      </h2>
      {agenda.isError ? (
        <Button variant="link" onClick={() => void agenda.refetch()}>
          {t('today.booking.retry')}
        </Button>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {[...people.values()].map((item) => (
            <Button key={item.id} variant="outline" onClick={() => setPerson(item)}>
              <CalendarPlus aria-hidden="true" />
              {item.name}
            </Button>
          ))}
        </div>
      )}
      {person && people.has(person.id) && (
        <BookingSteps person={person} now={now} lookups={lookups} onClose={() => setPerson(null)} />
      )}
    </section>
  )
}

function BookingSteps({
  person,
  now,
  lookups,
  onClose,
}: {
  person: Person
  now: Date
  lookups: AgendaLookups
  onClose: () => void
}) {
  const { t } = useTranslation(['overview', 'common'])
  const locale = useLocale()
  const preferences = useAgendaPreferences()
  const [selected, setSelected] = useState<string[]>([])
  /** The day whose times are shown (`days.length` = review), or `null` while choosing days. */
  const [current, setCurrent] = useState<number | null>(null)
  /** By chosen day: the proposed appointment, then the user's edits. */
  const [drafts, setDrafts] = useState<Record<string, SessionDraft>>({})
  const [returning, setReturning] = useState(false)
  /** Feedback of the last chosen time and the direction of the day transition. */
  const [justChosen, setJustChosen] = useState<string | null>(null)
  const [forward, setForward] = useState(true)
  const days = selected.toSorted()
  const reviewing = current !== null && current >= days.length
  const day = current === null || reviewing ? null : parseLocalDate(days[current] ?? '')
  const weekday = (date: Date) =>
    `${date.getDate()} ${date.toLocaleDateString(locale, { weekday: 'long' })}`
  const steps = 2 + Math.max(1, days.length)
  const chosen = days.flatMap((date) => {
    const draft = drafts[date]
    return draft ? [{ date, draft }] : []
  })
  const save = useSaveSessionBatch()
  const errorMessage = useAgendaErrorMessage()
  const toggle = (date: string) => {
    setReturning(false)
    setSelected((prev) => (prev.includes(date) ? prev.filter((d) => d !== date) : [...prev, date]))
  }
  const goTo = (index: number) => {
    setForward(current === null || index > current)
    setJustChosen(null)
    setCurrent(index)
  }
  const back = current !== null && current > 0 && (
    <Button variant="outline" onClick={() => goTo(current - 1)}>
      {t('today.booking.previousDay')}
    </Button>
  )
  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      // The time screens are titled with their day: the most visible place in the sheet.
      title={
        reviewing
          ? t('today.booking.review')
          : day
            ? longDay(day, locale)
            : t('today.booking.chooseDay')
      }
      description={t(day ? 'today.booking.timeStep' : 'today.booking.step', {
        step: current === null ? 1 : current + 2,
        steps,
        person: person.name,
      })}
      footer={
        reviewing ? (
          <>
            {back}
            <Button
              disabled={save.isPending || !chosen.length}
              onClick={() =>
                save.mutate(chosen.map(({ draft }) => draft).toSorted(byStart), {
                  onSuccess: (saved) => {
                    toast.success(t('today.booking.saved', { count: saved.length }))
                    onClose()
                  },
                })
              }
            >
              {save.isPending && <Loader2 className="motion-safe:animate-spin" aria-hidden="true" />}
              {t('today.booking.confirm')}
            </Button>
          </>
        ) : day ? (
          <>
            {back}
            <Button
              variant="outline"
              onClick={() => {
                setReturning(true)
                setCurrent(null)
              }}
            >
              {t('today.booking.changeDay')}
            </Button>
          </>
        ) : (
          preferences.data && (
            <Button disabled={!days.length} onClick={() => goTo(0)}>
              {t('today.booking.confirmDays')}
            </Button>
          )
        )
      }
    >
      {reviewing ? (
        <>
          {save.isError && (
            <p role="alert" className="mb-3 text-sm text-destructive">
              {errorMessage(save.error)}
            </p>
          )}
          <ChosenFeedback start={justChosen} />
          <BookingReview
            drafts={chosen}
            lookups={lookups}
            onChange={(date, draft) => {
              save.reset()
              setDrafts((prev) => ({ ...prev, [date]: draft }))
            }}
          />
        </>
      ) : day && current !== null ? (
        <>
          {days.length > 1 && (
            <DayTracker
              days={days}
              current={current}
              drafts={drafts}
              onSelect={goTo}
            />
          )}
          <ChosenFeedback start={justChosen} />
          <div
            key={days[current]}
            className={cn(
              'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200',
              forward ? 'motion-safe:slide-in-from-right-2' : 'motion-safe:slide-in-from-left-2',
            )}
          >
            <p tabIndex={-1} ref={focusStep} className="sr-only">
              {t('today.booking.timeFor', { day: longDay(day, locale) })}
            </p>
            <BookingTimes
              person={person}
              day={day}
              now={now}
              chosen={drafts[days[current] ?? '']?.startDate}
              onChoose={(draft) => {
                setDrafts((prev) => ({ ...prev, [days[current] ?? '']: draft }))
                setForward(true)
                setJustChosen(draft.startDate)
                setCurrent(current + 1)
              }}
            />
          </div>
        </>
      ) : preferences.isError ? (
        <Button variant="link" onClick={() => void preferences.refetch()}>
          {t('today.booking.retry')}
        </Button>
      ) : !preferences.data ? (
        <p role="status">{t('common:status.loading')}</p>
      ) : (
        <>
          <div
            role="group"
            aria-label={t('today.booking.chooseDay')}
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
          >
            {Array.from({ length: DAYS_SHOWN }, (_, index) => addDays(now, index + 2))
              .filter((date) => preferences.data.showWeekends || ![0, 6].includes(date.getDay()))
              .map((date) => {
                const key = toLocalDate(date)
                const pressed = selected.includes(key)
                return (
                  <Button
                    key={key}
                    variant="outline"
                    aria-pressed={pressed}
                    ref={returning && days[0] === key ? focusStep : undefined}
                    onClick={() => toggle(key)}
                    className={cn(pressed && SELECTED)}
                  >
                    {pressed && <Check aria-hidden="true" />}
                    {weekday(date)}
                  </Button>
                )
              })}
          </div>
          <p role="status" className="mt-3 text-sm font-semibold">
            {t('today.booking.selectedDays', { count: days.length })}
          </p>
        </>
      )}
    </ResponsiveSheet>
  )
}

const byStart = (a: SessionDraft, b: SessionDraft) => a.startDate.localeCompare(b.startDate)

/** Two weeks of days to choose from, starting the day after tomorrow. */
const DAYS_SHOWN = 14

/** Same look as the selected slots of the agenda batch planner. */
const SELECTED = 'border-primary bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary'

/** Step indicator of the time screens: done days (with their time), current and upcoming. */
function DayTracker({
  days,
  current,
  drafts,
  onSelect,
}: {
  days: string[]
  current: number
  drafts: Record<string, SessionDraft>
  onSelect: (index: number) => void
}) {
  const { t } = useTranslation('overview')
  const locale = useLocale()
  return (
    <ol
      aria-label={t('today.booking.tracker')}
      className="-mx-1 mb-4 flex flex-nowrap gap-2 overflow-x-auto px-1 py-1 [scrollbar-width:none]"
    >
      {days.map((date, index) => {
        const start = drafts[date]?.startDate
        const parsed = parseLocalDate(date)
        const label = parsed
          ? `${parsed.toLocaleDateString(locale, { weekday: 'short' })} ${parsed.getDate()}`
          : date
        const isCurrent = index === current
        const content = (
          <>
            {start && !isCurrent && (
              <Check className="size-3.5 motion-safe:animate-in motion-safe:zoom-in-95" aria-hidden="true" />
            )}
            <span>{label}</span>
            {start && <span className="tabular-nums font-semibold">{formatTime(start)}</span>}
          </>
        )
        const chip =
          'inline-flex h-9 items-center gap-1 rounded-full border px-3 text-sm whitespace-nowrap transition-colors duration-150'
        return (
          <li key={date} className="shrink-0" ref={isCurrent ? revealChip : undefined}>
            {start && !isCurrent ? (
              <button
                type="button"
                onClick={() => onSelect(index)}
                aria-label={t('today.booking.trackerDone', { day: label, time: formatTime(start) })}
                className={cn(chip, SELECTED, 'outline-none focus-visible:ring-2 focus-visible:ring-ring')}
              >
                {content}
              </button>
            ) : (
              <span
                aria-current={isCurrent ? 'step' : undefined}
                className={cn(
                  chip,
                  isCurrent
                    ? 'border-primary bg-primary font-semibold text-primary-foreground'
                    : 'border-dashed text-muted-foreground',
                )}
              >
                {content}
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/**
 * Announces the time just chosen. Visually the tracker chip is the feedback (check + time), so the
 * times never move.
 */
function ChosenFeedback({ start }: { start: string | null }) {
  const { t } = useTranslation('overview')
  const locale = useLocale()
  return (
    <p role="status" className="sr-only">
      {start &&
        t('today.booking.chosen', { day: formatLongDay(start, locale), time: formatTime(start) })}
    </p>
  )
}

function revealChip(node: HTMLElement | null) {
  node?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

/** "Giovedì 26 dicembre". */
function longDay(date: Date, locale: string) {
  const text = date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function focusStep(node: HTMLElement | null) {
  node?.focus()
}

function BookingReview({
  drafts,
  lookups,
  onChange,
}: {
  drafts: { date: string; draft: SessionDraft }[]
  lookups: AgendaLookups
  onChange: (date: string, draft: SessionDraft) => void
}) {
  const { t } = useTranslation(['overview', 'common'])
  const locale = useLocale()
  const [editing, setEditing] = useState<string | null>(null)
  return (
    <>
      <p className="mb-3 text-sm text-muted-foreground">{t('today.booking.reviewHint')}</p>
      <ul ref={focusStep} tabIndex={-1} aria-label={t('today.booking.review')} className="divide-y rounded-xl border outline-none">
        {drafts.map(({ date, draft }) => {
          const when = `${formatLongDay(draft.startDate, locale)} · ${formatTime(draft.startDate)}`
          return (
            <li key={date} className="flex items-center gap-2 py-2 pr-2 pl-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  <time dateTime={draft.startDate}>{when}</time>
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  {t('today.booking.details', {
                    service: lookups.agendaServiceName(draft.serviceId),
                    minutes: draft.durationMinutes,
                  })}
                </p>
              </div>
              {(draft.participants ?? []).map((participant) =>
                participant.packageId ? (
                  <CompactPackageBadge
                    key={participant.clientId}
                    dense
                    {...lookups.packageBalance(participant.packageId)}
                  />
                ) : (
                  <MoneyText
                    key={participant.clientId}
                    cents={participant.priceCents}
                    className="shrink-0 text-[0.9375rem] font-semibold tabular-nums"
                  />
                ),
              )}
              <Button
                variant="ghost"
                size="icon"
                className="size-11 shrink-0"
                aria-label={t('today.booking.edit', { when })}
                onClick={() => setEditing(date)}
              >
                <Pencil aria-hidden="true" />
              </Button>
            </li>
          )
        })}
      </ul>
      <SessionDraftEditor
        draft={drafts.find((item) => item.date === editing)?.draft ?? null}
        onApply={(draft) => {
          if (editing) onChange(editing, draft)
          setEditing(null)
        }}
        onClose={() => setEditing(null)}
      />
    </>
  )
}

function BookingTimes({
  person,
  day,
  now,
  chosen,
  onChoose,
}: {
  person: Person
  day: Date
  now: Date
  chosen: string | undefined
  /** The proposed appointment at the chosen time (same choices as the agenda editor). */
  onChoose: (draft: SessionDraft) => void
}) {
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
        const pressed = chosen?.slice(0, 16) === time.start.slice(0, 16)
        return (
          <Button
            key={time.start}
            variant="outline"
            aria-pressed={pressed}
            onClick={() => {
              const proposal = proposeAt(time.start)
              if (proposal && client.data)
                onChoose(proposedDraft(person.id, client.data.preferredPaymentMethod, proposal))
            }}
            className={cn(pressed && SELECTED)}
          >
            {formatTime(time.start)}
          </Button>
        )
      })}
    </div>
  )
}
