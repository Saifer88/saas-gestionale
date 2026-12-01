import {
  AlertTriangle,
  CalendarPlus,
  ChevronRight,
  CircleAlert,
  Layers,
  UserPlus,
  Users,
  CalendarCheck,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { Overview, TodayAppointment } from '@/api/types'
import { EmptyState } from '@/components/app/EmptyState'
import { MoneyText } from '@/components/app/MoneyText'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAgendaLookups, type AgendaLookups } from '@/features/agenda/useAgenda'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { addDays, formatLongDay, parseTime, toLocalDate } from '@/lib/dates'
import { useNow, useOverview } from './useOverview'

const CARD = 'rounded-2xl border bg-card shadow-card'

/** Deep link of an appointment: the Agenda day with its detail sheet (same as the push). */
function sessionLink(day: string, sessionId: string): string {
  return `/agenda?vista=giorno&data=${day}&sessione=${sessionId}`
}

/**
 * Panoramica (Swift `OverviewView`): shortcuts, today's and tomorrow's appointments, income
 * counters, weekly counters and the amounts to collect per client. Mobile: one column with the
 * appointments first; desktop: counters (2/3) next to the appointments (1/3).
 */
export function OverviewPage() {
  const { t } = useTranslation(['overview', 'common'])
  const locale = useLocale()
  const now = useNow()
  const today = toLocalDate(now)
  const tomorrow = toLocalDate(addDays(now, 1))
  const overview = useOverview(today)
  const lookups = useAgendaLookups()

  let body: ReactNode
  if (overview.isPending) {
    body = <OverviewSkeleton />
  } else if (overview.isError) {
    body = (
      <EmptyState
        icon={AlertTriangle}
        title={t('loadError')}
        description={t('common:errors.generic')}
        action={
          <Button type="button" variant="outline" onClick={() => void overview.refetch()}>
            {t('common:actions.retry')}
          </Button>
        }
      />
    )
  } else {
    body = (
      <OverviewBody
        data={overview.data}
        lookups={lookups}
        today={today}
        tomorrow={tomorrow}
        now={now}
      />
    )
  }

  return (
    <>
      <PageHeader title={t('title')} subtitle={formatLongDay(now, locale)}>
        <Shortcuts />
      </PageHeader>
      <div className="mx-auto max-w-[1200px] px-4 pb-8 lg:px-8">{body}</div>
    </>
  )
}

function Shortcuts() {
  const { t } = useTranslation('overview')
  const items: { to: string; icon: LucideIcon; label: string; short: string; testId: string }[] = [
    {
      to: '/agenda?appuntamento=new',
      icon: CalendarPlus,
      label: t('shortcuts.appointmentLabel'),
      short: t('shortcuts.appointment'),
      testId: 'shortcut-appointment',
    },
    {
      to: '/clienti?editor=new',
      icon: UserPlus,
      label: t('shortcuts.clientLabel'),
      short: t('shortcuts.client'),
      testId: 'shortcut-client',
    },
    {
      to: '/pacchetti?pacchetto=new&tipo=lezioni',
      icon: Layers,
      label: t('shortcuts.packageLabel'),
      short: t('shortcuts.package'),
      testId: 'shortcut-package',
    },
  ]
  return (
    <nav aria-label={t('shortcuts.label')}>
      <ul className="grid grid-cols-3 gap-2.5 sm:flex sm:flex-wrap">
        {items.map(({ to, icon: Icon, label, short, testId }) => (
          <li key={testId}>
            <Link
              to={to}
              viewTransition
              aria-label={label}
              data-testid={testId}
              className="pressable flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border bg-card px-2 py-2 text-sm font-medium shadow-card transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:min-h-11 sm:flex-row sm:gap-2 sm:px-4"
            >
              <Icon className="size-5 text-link" strokeWidth={1.9} aria-hidden="true" />
              <span aria-hidden="true">{short}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

interface BodyProps {
  data: Overview
  lookups: AgendaLookups
  today: string
  tomorrow: string
  now: Date
}

function OverviewBody({ data, lookups, today, tomorrow, now }: BodyProps) {
  const { t } = useTranslation('overview')
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 lg:items-start">
      {/* DOM order = mobile order: appointments first. On desktop they move to the right column. */}
      <div className="min-w-0 space-y-5 lg:col-start-3 lg:row-start-1">
        <DayList
          testId="overview-today"
          title={t('days.today')}
          empty={t('days.emptyToday')}
          day={today}
          appointments={data.todayAppointments}
          lookups={lookups}
          now={now}
        />
        <DayList
          testId="overview-tomorrow"
          title={t('days.tomorrow')}
          empty={t('days.emptyTomorrow')}
          day={tomorrow}
          appointments={data.tomorrowAppointments}
          lookups={lookups}
          now={now}
        />
      </div>
      <div className="min-w-0 space-y-5 lg:col-span-2 lg:col-start-1 lg:row-start-1">
        <IncomeCard income={data.income} />
        <WeekCard week={data.week} />
        <UnpaidCard unpaid={data.unpaidByClient} lookups={lookups} />
      </div>
    </div>
  )
}

function SectionTitle({
  id,
  children,
  trailing,
}: {
  id: string
  children: ReactNode
  trailing?: ReactNode
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-1 pb-2">
      <h2 id={id} className="text-[1.0625rem] font-semibold">
        {children}
      </h2>
      {trailing}
    </div>
  )
}

function endMinutes(appointment: TodayAppointment): number {
  return (parseTime(appointment.time) ?? 0) + appointment.durationMinutes
}

function DayList({
  testId,
  title,
  empty,
  day,
  appointments,
  lookups,
  now,
}: {
  testId: string
  title: string
  empty: string
  day: string
  appointments: TodayAppointment[]
  lookups: AgendaLookups
  now: Date
}) {
  const { t } = useTranslation('overview')
  const headingId = `${testId}-title`
  const isToday = day === toLocalDate(now)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  return (
    <section aria-labelledby={headingId} data-testid={testId}>
      <SectionTitle
        id={headingId}
        trailing={
          appointments.length > 0 && (
            <span className="text-sm text-muted-foreground">
              {t('days.count', { count: appointments.length })}
            </span>
          )
        }
      >
        {title}
      </SectionTitle>
      <div className={cn(CARD, 'overflow-hidden')}>
        {appointments.length === 0 ? (
          <p className="px-4 py-5 text-[0.9375rem] text-muted-foreground">{empty}</p>
        ) : (
          <ul className="divide-y">
            {appointments.map((appointment) => (
              <AppointmentRow
                key={appointment.sessionId}
                appointment={appointment}
                day={day}
                lookups={lookups}
                done={
                  appointment.status === 'COMPLETED' ||
                  (isToday && endMinutes(appointment) <= nowMinutes)
                }
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function AppointmentRow({
  appointment,
  day,
  lookups,
  done,
}: {
  appointment: TodayAppointment
  day: string
  lookups: AgendaLookups
  done: boolean
}) {
  const { t } = useTranslation(['overview', 'common'])
  const start = appointment.time.slice(0, 5)
  const endTotal = endMinutes(appointment)
  const pad = (n: number) => String(n).padStart(2, '0')
  const end = `${pad(Math.floor(endTotal / 60) % 24)}:${pad(endTotal % 60)}`
  const course = lookups.courseName(appointment.courseId)
  const names = appointment.clientIds.map((id) => lookups.knownClientName(id))
  const people =
    course ||
    (names.length === 0
      ? t('appointment.noClients')
      : names.length > 2
        ? t('appointment.participants', { count: names.length })
        : names.map((name) => name ?? t('appointment.unknownClient')).join(', '))
  const service = lookups.serviceName(appointment.serviceId)
  return (
    <li data-testid="overview-appointment" data-done={done || undefined}>
      <Link
        to={sessionLink(day, appointment.sessionId)}
        viewTransition
        className={cn(
          'pressable flex min-h-16 items-center gap-3 px-4 py-3 transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          done && 'text-muted-foreground',
        )}
      >
        <span className="w-[3.25rem] shrink-0 tabular">
          <span className={cn('block text-[0.9375rem] font-semibold', !done && 'text-foreground')}>
            {start}
          </span>
          <span className="block text-xs text-muted-foreground">{end}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              'block truncate text-[0.9375rem] font-medium',
              !done && 'text-foreground',
            )}
          >
            {people}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
            {service && <span className="truncate">{service}</span>}
            {appointment.status === 'PROVISIONAL' && (
              <span className="shrink-0 rounded-full bg-warning/15 px-2 py-px text-xs font-medium text-warning">
                {t('common:sessionStatus.PROVISIONAL')}
              </span>
            )}
            {done && <span className="sr-only">{t('appointment.done')}</span>}
          </span>
        </span>
        {appointment.totalPriceCents > 0 && (
          <MoneyText
            cents={appointment.totalPriceCents}
            tone={done ? 'muted' : 'default'}
            peek={false}
            className="text-[0.9375rem]"
          />
        )}
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  )
}

function IncomeCard({ income }: { income: Overview['income'] }) {
  const { t } = useTranslation('overview')
  const rows = [
    { key: 'week', label: t('income.week'), cents: income.weekCents },
    { key: 'month', label: t('income.month'), cents: income.monthCents },
    { key: 'year', label: t('income.year'), cents: income.yearCents },
    { key: 'forecast', label: t('income.forecast'), cents: income.forecastCents },
  ] as const
  return (
    <section aria-labelledby="overview-income-title" data-testid="overview-income">
      <SectionTitle id="overview-income-title">{t('income.title')}</SectionTitle>
      <div className={cn(CARD, 'p-3')}>
        <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {rows.map((row) => (
            <div
              key={row.key}
              data-testid={`overview-income-${row.key}`}
              className={cn(
                'min-w-0 rounded-xl px-3 pt-2.5 pb-3',
                row.key === 'forecast'
                  ? 'bg-muted'
                  : 'bg-[color-mix(in_srgb,var(--primary)_9%,var(--card))]',
              )}
            >
              <dt className="text-sm text-muted-foreground">{row.label}</dt>
              <dd className="mt-1 text-xl font-semibold">
                <MoneyText cents={row.cents} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="px-1 pt-2 text-sm leading-snug text-muted-foreground">{t('income.footer')}</p>
    </section>
  )
}

function WeekCard({ week }: { week: Overview['week'] }) {
  const { t } = useTranslation('overview')
  const counters = [
    { key: 'lessons', icon: CalendarCheck, label: t('week.lessons'), value: week.plannedLessons },
    { key: 'clients', icon: Users, label: t('week.clients'), value: week.bookedClients },
  ] as const
  return (
    <section aria-labelledby="overview-week-title" data-testid="overview-week">
      <SectionTitle id="overview-week-title">{t('week.title')}</SectionTitle>
      <dl className="grid grid-cols-2 gap-2.5">
        {counters.map(({ key, icon: Icon, label, value }) => (
          <div key={key} data-testid={`overview-week-${key}`} className={cn(CARD, 'px-4 py-3')}>
            <dt className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Icon className="size-4 text-link" aria-hidden="true" />
              {label}
            </dt>
            <dd className="mt-1 text-2xl font-semibold tabular">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function UnpaidCard({
  unpaid,
  lookups,
}: {
  unpaid: Overview['unpaidByClient']
  lookups: AgendaLookups
}) {
  const { t } = useTranslation('overview')
  return (
    <section aria-labelledby="overview-unpaid-title" data-testid="overview-unpaid">
      <SectionTitle
        id="overview-unpaid-title"
        trailing={
          unpaid.length > 0 && (
            <span className="text-sm text-muted-foreground tabular">
              {t('unpaid.countLabel', { count: unpaid.length })}
            </span>
          )
        }
      >
        <span className="flex items-center gap-1.5">
          <CircleAlert className="size-[1.125rem] text-destructive" aria-hidden="true" />
          {t('unpaid.title')}
        </span>
      </SectionTitle>
      <div className={cn(CARD, 'overflow-hidden')}>
        {unpaid.length === 0 ? (
          <p className="px-4 py-5 text-[0.9375rem] text-muted-foreground">{t('unpaid.empty')}</p>
        ) : (
          <ul className="divide-y">
            {unpaid.map((row) => (
              <li key={row.clientId} data-testid="overview-unpaid-row">
                <Link
                  to={`/clienti/${row.clientId}`}
                  viewTransition
                  className="pressable flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9375rem] font-medium">
                      {lookups.knownClientName(row.clientId) ?? t('appointment.unknownClient')}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {t('unpaid.lessons', { count: row.sessionCount })}
                    </span>
                  </span>
                  <MoneyText
                    cents={row.totalCents}
                    tone="negative"
                    peek={false}
                    className="text-[0.9375rem] font-semibold"
                  />
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function OverviewSkeleton() {
  const { t } = useTranslation()
  return (
    <div role="status" aria-live="polite" className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <span className="sr-only">{t('status.loading')}</span>
      <div aria-hidden="true" className="min-w-0 space-y-5 lg:col-start-3 lg:row-start-1">
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-32 w-full rounded-2xl" />
      </div>
      <div
        aria-hidden="true"
        className="min-w-0 space-y-5 lg:col-span-2 lg:col-start-1 lg:row-start-1"
      >
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    </div>
  )
}
