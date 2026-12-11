import { AlertTriangle, Banknote, ChevronDown, Hand, Plus, Search } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import type { Expense } from '@/api/types'
import { AddFab } from '@/components/app/AddFab'
import { EmptyState } from '@/components/app/EmptyState'
import { ListSkeleton } from '@/components/app/ListSkeleton'
import { MoneyText } from '@/components/app/MoneyText'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/cn'
import { useLocale } from '@/i18n'
import { addDays, formatDay, formatMonth, toLocalDate } from '@/lib/dates'
import { key } from '@/lib/text'
import { useIsDesktop, useMediaQuery } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { isAutomaticFee } from './domain/fees'
import { expenseDetailsUrl, readExpenseFilter, type ExpensePeriod } from './domain/filter'
import type { ExpenseSummary } from './domain/totals'
import {
  currentMonthWindow,
  expenseCategory,
  occurrences,
  summarize,
  total,
  totalPersonal,
  totalTaxPayments,
  yearToDateWindow,
} from './domain/totals'
import { EXPENSE_PARAM, ExpenseEditor } from './ExpenseEditor'
import { ExpenseRow, ROW_GRID } from './ExpenseRow'
import { ExpenseTotals } from './ExpenseTotals'
import { expenseToDraft, useDeleteExpense, useExpenses, useSaveExpense } from './useExpenses'

const UNDO_MS = 5000
/** The search field appears once the list is long enough to need it. */
const SEARCH_FROM = 8
const SWIPE_HINT_KEY = 'gestionale.expenses.swipeHintSeen'
const RECURRING_COLLAPSED_KEY = 'gestionale.expenses.recurringCollapsed'
const CATEGORIES = [
  'business',
  'personal',
  'taxPayments',
] as const satisfies readonly (keyof ExpenseSummary)[]

function readFlag(storageKey: string) {
  try {
    return localStorage.getItem(storageKey) === '1'
  } catch {
    return false
  }
}

function writeFlag(storageKey: string, value: boolean) {
  try {
    if (value) localStorage.setItem(storageKey, '1')
    else localStorage.removeItem(storageKey)
  } catch {
    // Private mode: the preference only lasts for this visit.
  }
}

/** One-time expenses grouped by calendar month, newest month first (input already sorted). */
function byMonth(expenses: Expense[]) {
  const groups = new Map<string, Expense[]>()
  for (const expense of expenses) {
    const month = expense.date.slice(0, 7)
    groups.set(month, [...(groups.get(month) ?? []), expense])
  }
  return [...groups.entries()]
}

const newestFirst = (a: Expense, b: Expense) => b.date.localeCompare(a.date)

/**
 * Spese (Swift `ExpensesView`): totals card, "Ricorrenti mensili" and "Una tantum" sections,
 * editor sheet and delete with undo. Mobile: one column; desktop: list | sticky totals.
 */
export function ExpensesPage() {
  const { t } = useTranslation(['expenses', 'common'])
  const expenses = useExpenses()
  const editor = useSearchParamSheet(EXPENSE_PARAM)
  const remove = useDeleteExpense()
  const recreate = useSaveExpense()
  const [now] = useState(() => new Date())
  const [params] = useSearchParams()
  const locale = useLocale()
  const navigate = useNavigate()
  const isDesktop = useIsDesktop()
  const touch = useMediaQuery('(pointer: coarse)')
  const filter = useMemo(() => readExpenseFilter(params), [params])
  const anchor = filter?.anchor ?? now
  const [chosenPeriod, setChosenPeriod] = useState<ExpensePeriod>('month')
  const period = filter?.period ?? chosenPeriod
  const [search, setSearch] = useState('')
  const [swipedId, setSwipedId] = useState<string | null>(null)
  const [hintSeen, setHintSeen] = useState(() => readFlag(SWIPE_HINT_KEY))
  const [recurringCollapsed, setRecurringCollapsed] = useState(() =>
    readFlag(RECURRING_COLLAPSED_KEY),
  )
  const month = toLocalDate(anchor).slice(0, 7)
  const categoryUrl = (category: keyof ExpenseSummary, nextPeriod = period) =>
    expenseDetailsUrl(
      month,
      nextPeriod,
      category,
      nextPeriod === 'year' && filter?.through ? toLocalDate(filter.through) : undefined,
    )
  const changePeriod = (next: ExpensePeriod) => {
    setChosenPeriod(next)
    if (filter) void navigate(categoryUrl(filter.category, next))
  }
  const dismissHint = () => {
    setHintSeen(true)
    writeFlag(SWIPE_HINT_KEY, true)
  }
  const swipe = (id: string | null) => {
    setSwipedId(id)
    if (id) dismissHint()
  }
  const monthLabel = formatMonth(anchor, locale)
  const periodLabel = filter?.through
    ? t('totals.yearThrough', { day: formatDay(filter.through, locale) })
    : filter?.period === 'year'
      ? t('totals.year', { month: monthLabel })
      : monthLabel

  const { recurring, oneTime, summary, counts } = useMemo(() => {
    const list = expenses.data ?? []
    const window = filter?.through
      ? { from: new Date(anchor.getFullYear(), 0, 1), to: addDays(filter.through, 1) }
      : filter?.period === 'year'
        ? yearToDateWindow(anchor)
        : currentMonthWindow(anchor)
    const counts = new Map<string, number>()
    const visible = filter
      ? list.filter((expense) => {
          if (expenseCategory(expense) !== filter.category) return false
          const count = occurrences(expense, window.from, window.to)
          counts.set(expense.id, count)
          return count > 0
        })
      : list
    const summary = expenses.data ? summarize(expenses.data, anchor) : undefined
    if (summary && filter?.through) {
      summary.business.year = total(list, window.from, window.to)
      summary.personal.year = totalPersonal(list, window.from, window.to)
      summary.taxPayments.year = totalTaxPayments(list, window.from, window.to)
    }
    const needle = key(search.trim())
    const found = needle ? visible.filter((e) => key(e.name).includes(needle)) : visible
    return {
      counts,
      recurring: found.filter((e) => e.kind === 'RECURRING').sort(newestFirst),
      oneTime: found.filter((e) => e.kind !== 'RECURRING').sort(newestFirst),
      summary,
    }
  }, [expenses.data, anchor, filter, search])
  const peekId =
    touch && !hintSeen
      ? [...recurring, ...oneTime].find((expense) => !isAutomaticFee(expense))?.id
      : undefined
  const rowProps = { swipedId, onSwipe: swipe, peekId }

  const openEditor = (expense: Expense) => {
    editor.open(expense.id)
  }

  const restoreExpense = (expense: Expense) => {
    // mutateAsync: per-call `mutate` callbacks are dropped when another call starts.
    recreate.mutateAsync({ id: null, draft: expenseToDraft(expense) }).catch(() => {
      toast.error(t('delete.restoreFailed'))
    })
  }

  const deleteExpense = (expense: Expense) => {
    remove.mutateAsync(expense).then(
      () => {
        toast(t('delete.done'), {
          description: expense.name,
          duration: UNDO_MS,
          action: {
            label: t('delete.undo'),
            onClick: () => {
              restoreExpense(expense)
            },
          },
        })
      },
      () => {
        toast.error(t('delete.failed'))
      },
    )
  }

  let body: ReactNode
  if (expenses.isPending) {
    body = (
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
        <ListSkeleton rows={6} avatar={false} trailing />
      </div>
    )
  } else if (expenses.isError) {
    body = (
      <EmptyState
        icon={AlertTriangle}
        title={t('list.loadError')}
        description={t('common:errors.generic')}
        action={
          <Button variant="outline" onClick={() => void expenses.refetch()}>
            {t('common:actions.retry')}
          </Button>
        }
      />
    )
  } else if (search.trim() && !recurring.length && !oneTime.length) {
    body = <p className="rounded-2xl border bg-card p-4">{t('list.searchEmpty')}</p>
  } else if (filter && !recurring.length && !oneTime.length) {
    body = <p className="rounded-2xl border bg-card p-4">{t('list.noMatches')}</p>
  } else if (expenses.data.length === 0) {
    body = (
      <EmptyState
        icon={Banknote}
        title={t('list.emptyTitle')}
        description={t('list.emptyBody')}
        action={
          <Button
            onClick={() => {
              editor.open('new')
            }}
          >
            <Plus aria-hidden="true" />
            {t('newExpense')}
          </Button>
        }
      />
    )
  } else {
    body = (
      <div className="space-y-7">
        {peekId && (
          <div
            role="note"
            className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-sm shadow-card"
          >
            <Hand className="size-5 shrink-0 text-link" aria-hidden="true" />
            <p className="min-w-0 flex-1">{t('list.swipeHint')}</p>
            <Button variant="ghost" size="sm" className="text-link" onClick={dismissHint}>
              {t('list.swipeHintDismiss')}
            </Button>
          </div>
        )}
        {recurring.length > 0 && (
          <ExpenseSection
            id="expenses-recurring"
            title={t('list.recurring')}
            expenses={recurring}
            counts={counts}
            onEdit={openEditor}
            onDelete={deleteExpense}
            collapsed={recurringCollapsed && !search.trim()}
            onToggle={() => {
              setRecurringCollapsed(!recurringCollapsed)
              writeFlag(RECURRING_COLLAPSED_KEY, !recurringCollapsed)
            }}
            {...rowProps}
          />
        )}
        {oneTime.length > 0 && (
          <ExpenseSection
            id="expenses-one-time"
            title={t('list.oneTime')}
            expenses={oneTime}
            counts={filter ? counts : undefined}
            onEdit={openEditor}
            onDelete={deleteExpense}
            groupByMonth
            {...rowProps}
          />
        )}
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title={t('title')}
        actions={
          isDesktop && (
            <Button
              variant="ghost"
              size="icon"
              className="text-link"
              aria-label={t('newExpense')}
              onClick={() => {
                editor.open('new')
              }}
            >
              <Plus className="size-6" aria-hidden="true" />
            </Button>
          )
        }
      />
      {!isDesktop && expenses.data?.length ? (
        <AddFab
          label={t('newExpense')}
          onClick={() => {
            editor.open('new')
          }}
        />
      ) : null}
      <div className="mx-auto max-w-[1200px] px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-8 lg:px-8">
        <ExpenseTotals
          summary={summary}
          now={anchor}
          yearThrough={filter?.through ?? undefined}
          period={period}
          onPeriodChange={changePeriod}
          active={filter ? { category: filter.category, period: filter.period } : undefined}
          className="mb-7 lg:sticky lg:top-[calc(var(--app-banner-height,0px)+3.5rem+env(safe-area-inset-top)+1rem)] lg:col-start-2 lg:row-start-1 lg:mb-0"
        />
        <div className="min-w-0 pb-20 lg:col-start-1 lg:row-start-1 lg:pb-0">
          {expenses.data && expenses.data.length > 0 && (
            <div className="mb-4 space-y-3">
              <nav aria-label={t('list.filters')} className="flex flex-wrap gap-2">
                {([null, ...CATEGORIES] as const).map((category) => {
                  const active = (filter?.category ?? null) === category
                  return (
                    <Link
                      key={category ?? 'all'}
                      to={category ? categoryUrl(category) : '/spese'}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm font-medium transition-colors',
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'bg-card text-foreground hover:bg-accent',
                      )}
                    >
                      {category
                        ? t(`totals.${category === 'taxPayments' ? 'tax' : category}Short`)
                        : t('list.filterAll')}
                    </Link>
                  )
                })}
              </nav>
              {expenses.data.length >= SEARCH_FROM && (
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 size-[1.125rem] -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    aria-label={t('list.search')}
                    placeholder={t('list.search')}
                    enterKeyHint="search"
                    autoComplete="off"
                    value={search}
                    className="pl-10"
                    onChange={(event) => {
                      setSearch(event.target.value)
                    }}
                  />
                </div>
              )}
            </div>
          )}
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">
              {filter
                ? t('list.filtered', {
                    category: t(`totals.${filter.category}`),
                    period: periodLabel,
                  })
                : t('list.all')}
            </h2>
            {filter && (
              <Link
                to="/spese"
                className="hidden text-sm font-medium text-link hover:opacity-80 lg:inline"
              >
                {t('list.clear')}
              </Link>
            )}
          </div>
          {body}
        </div>
      </div>
      <ExpenseEditor onDelete={deleteExpense} />
    </>
  )
}

interface ExpenseSectionProps {
  id: string
  title: string
  expenses: Expense[]
  counts?: ReadonlyMap<string, number>
  onEdit: (expense: Expense) => void
  onDelete: (expense: Expense) => void
  /** One sticky header with the subtotal per calendar month. */
  groupByMonth?: boolean
  collapsed?: boolean
  onToggle?: () => void
  swipedId: string | null
  onSwipe: (id: string | null) => void
  peekId?: string
}

function ExpenseSection({
  id,
  title,
  expenses,
  counts,
  onEdit,
  onDelete,
  groupByMonth = false,
  collapsed = false,
  onToggle,
  swipedId,
  onSwipe,
  peekId,
}: ExpenseSectionProps) {
  const { t } = useTranslation('expenses')
  const locale = useLocale()
  const listId = `${id}-list`
  const rows = (items: Expense[]) =>
    items.map((expense) => (
      <ExpenseRow
        key={expense.id}
        expense={expense}
        count={counts?.get(expense.id)}
        onEdit={onEdit}
        onDelete={onDelete}
        swiped={swipedId === expense.id}
        onSwipe={onSwipe}
        peek={peekId === expense.id}
      />
    ))
  const amount = (items: Expense[]) =>
    items.reduce((sum, expense) => sum + expense.amountCents * (counts?.get(expense.id) ?? 1), 0)
  return (
    <section aria-labelledby={id} className="space-y-2">
      <div className="flex items-center justify-between gap-2 px-1">
        <h2
          id={id}
          className="text-[0.8125rem] font-semibold tracking-wide text-muted-foreground uppercase"
        >
          {title}
        </h2>
        {onToggle && (
          <Button
            variant="ghost"
            size="sm"
            className="-mr-2 text-link"
            aria-expanded={!collapsed}
            aria-controls={listId}
            onClick={onToggle}
          >
            {collapsed
              ? t('list.expandRecurring', { count: expenses.length })
              : t('list.collapseRecurring')}
            <ChevronDown
              className={cn('size-4 transition-transform', !collapsed && 'rotate-180')}
              aria-hidden="true"
            />
          </Button>
        )}
      </div>
      <div
        id={listId}
        hidden={collapsed}
        className="overflow-clip rounded-2xl border bg-card shadow-card"
      >
        <div
          aria-hidden="true"
          className={cn(
            'hidden border-b px-4 py-2 pr-[3.25rem] text-xs font-medium text-muted-foreground lg:grid',
            ROW_GRID,
          )}
        >
          <span>{t('list.columns.name')}</span>
          <span>{t('list.columns.date')}</span>
          <span className="text-right">{t('list.columns.amount')}</span>
        </div>
        {groupByMonth ? (
          byMonth(expenses).map(([month, items]) => {
            const label = formatMonth(parseMonth(month), locale).replace(/^./, (c) =>
              c.toUpperCase(),
            )
            return (
              <div key={month} className="border-b last:border-b-0">
                <h3 className="sticky top-[calc(var(--app-banner-height,0px)+3.5rem+env(safe-area-inset-top))] z-10 flex items-baseline justify-between gap-3 border-b bg-muted/95 px-4 py-1.5 text-xs font-semibold text-muted-foreground backdrop-blur-sm">
                  <span>{label}</span>
                  <MoneyText cents={amount(items)} peek={false} className="tabular-nums" />
                </h3>
                <ul aria-label={label} className="divide-y">
                  {rows(items)}
                </ul>
              </div>
            )
          })
        ) : (
          <ul aria-labelledby={id} className="divide-y">
            {rows(expenses)}
          </ul>
        )}
      </div>
    </section>
  )
}

function parseMonth(month: string) {
  const [year, monthIndex] = month.split('-').map(Number)
  return new Date(year ?? 1970, (monthIndex ?? 1) - 1, 1)
}
