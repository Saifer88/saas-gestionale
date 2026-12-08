import { AlertTriangle, Banknote, Plus } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import type { Expense } from '@/api/types'
import { EmptyState } from '@/components/app/EmptyState'
import { ListSkeleton } from '@/components/app/ListSkeleton'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { useLocale } from '@/i18n'
import { addDays, formatDay, formatMonth } from '@/lib/dates'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { readExpenseFilter } from './domain/filter'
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
  const filter = useMemo(() => readExpenseFilter(params), [params])
  const anchor = filter?.anchor ?? now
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
    return {
      counts,
      recurring: visible.filter((e) => e.kind === 'RECURRING').sort(newestFirst),
      oneTime: visible.filter((e) => e.kind !== 'RECURRING').sort(newestFirst),
      summary,
    }
  }, [expenses.data, anchor, filter])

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
        {recurring.length > 0 && (
          <ExpenseSection
            id="expenses-recurring"
            title={t('list.recurring')}
            expenses={recurring}
            counts={counts}
            onEdit={openEditor}
            onDelete={deleteExpense}
          />
        )}
        {oneTime.length > 0 && (
          <ExpenseSection
            id="expenses-one-time"
            title={t('list.oneTime')}
            expenses={oneTime}
            onEdit={openEditor}
            onDelete={deleteExpense}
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
          <Button
            variant="ghost"
            size="icon"
            className="text-link"
            aria-label={t('newExpense')}
            title={t('newExpense')}
            onClick={() => {
              editor.open('new')
            }}
          >
            <Plus className="size-6" aria-hidden="true" />
          </Button>
        }
      />
      <div className="mx-auto max-w-[1200px] px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-8 lg:px-8">
        <ExpenseTotals
          summary={summary}
          now={anchor}
          yearThrough={filter?.through ?? undefined}
          className="mb-7 lg:sticky lg:top-[calc(var(--app-banner-height,0px)+3.5rem+env(safe-area-inset-top)+1rem)] lg:col-start-2 lg:row-start-1 lg:mb-0"
        />
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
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
              <Link to="/spese" className="text-sm text-link underline">
                {t('list.clear')}
              </Link>
            )}
          </div>
          {body}
        </div>
      </div>
      <ExpenseEditor />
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
}

function ExpenseSection({ id, title, expenses, counts, onEdit, onDelete }: ExpenseSectionProps) {
  const { t } = useTranslation('expenses')
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h2
        id={id}
        className="px-1 text-[0.8125rem] font-semibold tracking-wide text-muted-foreground uppercase"
      >
        {title}
      </h2>
      <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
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
        <ul aria-labelledby={id} className="divide-y">
          {expenses.map((expense) => (
            <ExpenseRow
              key={expense.id}
              expense={expense}
              count={counts?.get(expense.id)}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </ul>
      </div>
    </section>
  )
}
