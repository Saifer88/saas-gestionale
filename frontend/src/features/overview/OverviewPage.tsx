import { AlertTriangle, Calculator } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import type { OverviewFigures } from '@/api/overview'
import type { Uuid } from '@/api/types'
import { EmptyState } from '@/components/app/EmptyState'
import { PageHeader } from '@/components/app/PageHeader'
import { MoneyText } from '@/components/app/MoneyText'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { fullName } from '@/features/clients/domain/search'
import { useAllClients } from '@/features/clients/useClients'
import { useLocale } from '@/i18n'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import {
  addMonthsLocal,
  formatLongDay,
  formatMonth,
  startOfDayLocal,
  toLocalDate,
} from '@/lib/dates'
import { BestClientsCard } from './BestClientsCard'
import { ConversionsSheet } from './ConversionsSheet'
import { ExpensesCard, IncomeCard, PeriodComparison, PersonalCard } from './FinanceCards'
import { PeriodSwitcher } from './PeriodSwitcher'
import { ActivePackagesCard } from './ActivePackagesCard'
import { UnpaidCard } from './UnpaidCard'
import { useNow, useOverview, useOverviewUnpaid } from './useOverview'
import { OverviewHelp } from './parts'

/** Months the period stepper can go back or forward (keeps the URL parameter sane). */
const MAX_OFFSET = 240

/** `?mese=-1` → −1; anything else → 0 (the current month). */
function parseOffset(raw: string | null): number {
  const value = raw === null ? 0 : Number(raw)
  return Number.isInteger(value) && Math.abs(value) <= MAX_OFFSET ? value : 0
}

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
  const unpaid = useOverviewUnpaid()
  const conversionsSheet = useSearchParamSheet('conversioni')
  const conversions = overview.data?.conversions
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
        unpaid={unpaid}
        now={now}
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
      <PageHeader
        title={t('title')}
        subtitle={formatLongDay(now, locale)}
        actions={
          <>
            <Button asChild variant="outline" className="hidden lg:inline-flex">
              <Link to="/panoramica/oggi">{t('today.title')}</Link>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="text-link"
              data-testid="conversions-toggle"
              aria-label={t('conversions.open')}
              aria-haspopup="dialog"
              aria-expanded={conversionsSheet.isOpen}
              disabled={!conversions}
              onClick={() => {
                conversionsSheet.open('1')
              }}
            >
              <Calculator className="size-6" aria-hidden="true" />
            </Button>
          </>
        }
      />
      {conversions && (
        <ConversionsSheet
          conversions={conversions}
          open={conversionsSheet.isOpen}
          onOpenChange={(open) => {
            if (!open) conversionsSheet.close()
          }}
        />
      )}
      <div className="mx-auto max-w-[1200px] px-4 pb-8 lg:px-8">{body}</div>
    </>
  )
}

interface BodyProps {
  data: OverviewFigures
  unpaid: ReturnType<typeof useOverviewUnpaid>
  now: Date
  clientName: (id: Uuid) => string | undefined
  offset: number
  month: Date
  onOffsetChange: (offset: number) => void
  /** The previous month is still shown while the selected one loads. */
  stale: boolean
}

function OverviewBody({
  data,
  unpaid,
  now,
  clientName,
  offset,
  month,
  onOffsetChange,
  stale,
}: BodyProps) {
  const { t } = useTranslation('overview')
  const locale = useLocale()
  const monthLabel = formatMonth(data.period.monthStart, locale)
  const yearLabel = data.period.yearStart.slice(0, 4)
  const anchor = data.period.monthStart.slice(0, 7)
  const annualEnd =
    Number(yearLabel) > now.getFullYear()
      ? undefined
      : Number(yearLabel) === now.getFullYear()
        ? toLocalDate(now)
        : `${yearLabel}-12-31`
  const periods = {
    month: t('period.month', { month: monthLabel }),
    year: t('period.year', { year: yearLabel }),
    yearToMonth: t('period.yearToMonth', { month: monthLabel }),
  }
  const updating = { 'aria-busy': stale || undefined, 'data-stale': stale || undefined }
  const transition =
    'transition-opacity duration-150 data-[stale]:opacity-60 motion-reduce:transition-none'
  return (
    <div
      data-testid="overview-body"
      className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start"
    >
      <div className="min-w-0 space-y-5 lg:col-span-8">
        <section
          {...updating}
          aria-labelledby="overview-monthly-average-title"
          data-testid="overview-monthly-average"
          className={`rounded-2xl border bg-card p-4 shadow-card sm:p-6 ${transition}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <h2
                id="overview-monthly-average-title"
                className="text-sm font-medium text-muted-foreground"
              >
                {t('net.monthlyAverage')}
              </h2>
              <OverviewHelp
                section={t('net.monthlyAverage')}
                title={t('net.monthlyAverageHelpTitle')}
                description={
                  <>
                    {t('net.monthlyAverageHelp')}
                    <br />
                    <br />
                    <strong>{t('net.thirteenthMonth')}:</strong>{' '}
                    {data.netMonthlyAverageCents != null ? (
                      <MoneyText
                        cents={Math.round((data.netMonthlyAverageCents * 12) / 13)}
                        wholeEuros
                        peek={false}
                      />
                    ) : (
                      t('net.unavailable')
                    )}
                  </>
                }
              />
            </div>
            <span className="shrink-0 text-sm font-medium text-muted-foreground">{yearLabel}</span>
          </div>
          <p className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">
            {data.netMonthlyAverageCents != null ? (
              <MoneyText cents={data.netMonthlyAverageCents} animate tone="auto" wholeEuros />
            ) : (
              <span className="text-xl text-muted-foreground">{t('net.unavailable')}</span>
            )}
          </p>
        </section>
        <div className="rounded-2xl border bg-card p-4 shadow-card sm:p-6">
          <PeriodSwitcher offset={offset} month={month} onChange={onOffsetChange} />
          <div {...updating} className={transition}>
            <PeriodComparison
              period="month"
              anchor={anchor}
              income={data.income.monthCents}
              expenses={data.expenses.monthCents}
              breakdown={data.netProfit.month}
            />
            <PeriodComparison
              period="year"
              anchor={anchor}
              income={data.netProfit.year.blackCents + data.netProfit.year.whiteCents}
              expenses={data.netProfit.year.expensesCents}
              breakdown={data.netProfit.year}
              expensesThrough={annualEnd}
            />
          </div>
        </div>
        <div {...updating} className={transition}>
          <PersonalCard
            personal={data.personal}
            expenses={data.expenses}
            periods={periods}
            anchor={anchor}
          />
        </div>
      </div>
      <aside
        aria-label={t('current')}
        className="min-w-0 space-y-5 rounded-2xl bg-muted/50 p-4 lg:col-span-4 lg:row-span-2"
      >
        <p className="text-sm font-semibold text-muted-foreground">{t('current')}</p>
        <UnpaidCard query={unpaid} />
        <ActivePackagesCard now={now} clientName={clientName} />
      </aside>
      <div className="min-w-0 space-y-5 lg:col-span-8">
        <div {...updating} className={`grid min-w-0 gap-5 lg:grid-cols-2 ${transition}`}>
          <IncomeCard income={data.income} periods={periods} />
          <ExpensesCard expenses={data.expenses} periods={periods} anchor={anchor} />
          <div className="min-w-0 lg:col-span-2">
            <BestClientsCard best={data.bestClients} clientName={clientName} periods={periods} />
          </div>
        </div>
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
