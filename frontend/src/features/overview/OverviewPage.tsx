import { AlertTriangle, CalendarPlus, Layers, UserPlus, type LucideIcon } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import type { Overview, Uuid } from '@/api/types'
import { EmptyState } from '@/components/app/EmptyState'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { fullName } from '@/features/clients/domain/search'
import { useAllClients } from '@/features/clients/useClients'
import { useLocale } from '@/i18n'
import { addMonthsLocal, formatLongDay, startOfDayLocal, toLocalDate } from '@/lib/dates'
import { BestClientsCard } from './BestClientsCard'
import { ConversionsCard } from './ConversionsCard'
import { ExpensesCard, IncomeCard, PersonalCard } from './FinanceCards'
import { NetHourlyStat } from './NetHourlyStat'
import { NetProfitCard } from './NetProfitCard'
import { PeriodSwitcher } from './PeriodSwitcher'
import { UnpaidCard } from './UnpaidCard'
import { useNow, useOverview } from './useOverview'

/** Months the period stepper can go back or forward (keeps the URL parameter sane). */
const MAX_OFFSET = 240

/** `?mese=-1` → −1; anything else → 0 (the current month). */
function parseOffset(raw: string | null): number {
  const value = raw === null ? 0 : Number(raw)
  return Number.isInteger(value) && Math.abs(value) <= MAX_OFFSET ? value : 0
}

/**
 * Panoramica (Swift `OverviewView`): shortcuts, then what the user decides with. Mobile is one
 * column in reading order: the "as of today" group first (Da incassare, the action needed, and
 * Netto paga oraria), then the month stepper with the figures it drives (incassi, spese, utile
 * netto reale, spese personali, migliori clienti) and the conversions calculator last. Desktop
 * (≥1024px): same DOM order; the "today" group is the right column (4/12), the period group the
 * left (8/12), conversions full width. Keyboard order = reading order. `?mese=<offset>`.
 */
export function OverviewPage() {
  const { t } = useTranslation(['overview', 'common'])
  const locale = useLocale()
  const now = useNow()
  const today = toLocalDate(now)
  const [searchParams, setSearchParams] = useSearchParams()
  const offset = parseOffset(searchParams.get('mese'))
  const anchorDate = useMemo(
    () => addMonthsLocal(startOfDayLocal(new Date(`${today}T00:00:00`)), offset),
    [today, offset],
  )
  const overview = useOverview(today, toLocalDate(anchorDate))
  const clients = useAllClients()
  const clientNames = useMemo(
    () => new Map(clients.data?.map((client) => [client.id, fullName(client)])),
    [clients.data],
  )

  const setOffset = (next: number) => {
    setSearchParams(
      (params) => {
        const updated = new URLSearchParams(params)
        if (next === 0) updated.delete('mese')
        else updated.set('mese', String(next))
        return updated
      },
      { replace: true },
    )
  }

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
        clientName={(id) => clientNames.get(id)}
        offset={offset}
        month={new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1)}
        onOffsetChange={setOffset}
        stale={overview.isPlaceholderData}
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
  clientName: (id: Uuid) => string | undefined
  offset: number
  month: Date
  onOffsetChange: (offset: number) => void
  /** The previous month is still shown while the selected one loads. */
  stale: boolean
}

function OverviewBody({ data, clientName, offset, month, onOffsetChange, stale }: BodyProps) {
  return (
    <div
      aria-busy={stale || undefined}
      data-testid="overview-body"
      className="grid grid-cols-1 gap-5 transition-opacity duration-150 data-[stale]:opacity-60 motion-reduce:transition-none lg:grid-cols-12 lg:items-start"
      data-stale={stale || undefined}
    >
      {/*
        DOM order = mobile reading order = tab order. First what is always "as of today" (amounts
        to collect, net hourly rate), then the month stepper with the figures it drives. Desktop:
        the "today" group is the right column (the Swift top-right box), the period group the left.
      */}
      <div className="min-w-0 space-y-5 lg:col-span-4 lg:col-start-9 lg:row-start-1">
        <UnpaidCard unpaid={data.unpaidByClient} clientName={clientName} />
        <NetHourlyStat cents={data.netHourlyCents} />
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-5 lg:col-span-8 lg:col-start-1 lg:row-start-1 lg:grid-cols-2">
        <div className="min-w-0 lg:col-span-2">
          <PeriodSwitcher offset={offset} month={month} onChange={onOffsetChange} />
        </div>
        <IncomeCard income={data.income} />
        <ExpensesCard expenses={data.expenses} />
        <div className="min-w-0 lg:col-span-2">
          <NetProfitCard netProfit={data.netProfit} />
        </div>
        <div className="min-w-0 lg:col-span-2">
          <PersonalCard personal={data.personal} />
        </div>
        <div className="min-w-0 lg:col-span-2">
          <BestClientsCard best={data.bestClients} clientName={clientName} />
        </div>
      </div>
      <div className="min-w-0 lg:col-span-12">
        <ConversionsCard conversions={data.conversions} />
      </div>
    </div>
  )
}

function OverviewSkeleton() {
  const { t } = useTranslation()
  return (
    <div role="status" aria-live="polite" className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <span className="sr-only">{t('status.loading')}</span>
      <div aria-hidden="true" className="min-w-0 lg:col-span-4 lg:col-start-9 lg:row-start-1">
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
      <div
        aria-hidden="true"
        className="min-w-0 space-y-5 lg:col-span-8 lg:col-start-1 lg:row-start-1"
      >
        <Skeleton className="h-12 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    </div>
  )
}
