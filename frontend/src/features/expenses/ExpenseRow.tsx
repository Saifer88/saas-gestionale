import { Briefcase, Info, Landmark, Pencil, Trash2, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Expense } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { formatDay } from '@/lib/dates'
import { isAutomaticFee } from './domain/fees'

interface ExpenseRowProps {
  expense: Expense
  count?: number
  onEdit: (expense: Expense) => void
  onDelete: (expense: Expense) => void
}

/** Columns of a row from `lg` up: nome | data | importo | azioni. */
export const ROW_GRID = 'lg:grid lg:grid-cols-[minmax(0,1fr)_11rem_8rem] lg:items-center lg:gap-4'

function useDateLine(expense: Expense) {
  const { t } = useTranslation('expenses')
  const locale = useLocale()
  const day = formatDay(expense.date, locale)
  if (expense.kind !== 'RECURRING') return day
  if (expense.endDate) {
    return t('list.sinceUntil', { day, end: formatDay(expense.endDate, locale) })
  }
  return t('list.since', { day })
}

/**
 * One expense (Swift `ExpensesView.manualRow` / `automaticFeeRow`). Manual rows open the
 * editor on tap, have a trash button and a context menu (right click / long press) with
 * Modifica/Elimina. Automatic fees are read-only.
 */
export function ExpenseRow({ expense, count, onEdit, onDelete }: ExpenseRowProps) {
  return isAutomaticFee(expense) ? (
    <FeeRow expense={expense} />
  ) : (
    <ManualRow expense={expense} count={count} onEdit={onEdit} onDelete={onDelete} />
  )
}

function ExpenseName({ expense }: { expense: Expense }) {
  const { t } = useTranslation('expenses')
  const category = expense.taxPayment ? 'taxPayment' : expense.personal ? 'personal' : 'operative'
  const Icon =
    category === 'taxPayment' ? Landmark : category === 'personal' ? UserRound : Briefcase
  const label = t(`list.${category}`)
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span role="img" aria-label={label} title={label} className="shrink-0">
        <Icon
          className={cn(
            'size-4',
            category === 'taxPayment' && 'text-primary',
            category === 'personal' && 'text-personal',
            category === 'operative' && 'text-muted-foreground',
          )}
          aria-hidden="true"
        />
      </span>
      <span
        data-expense-name=""
        className="truncate text-[1.0625rem] leading-snug font-medium lg:text-[0.9375rem]"
      >
        {expense.name}
      </span>
    </span>
  )
}

function ManualRow({ expense, count, onEdit, onDelete }: ExpenseRowProps) {
  const { t } = useTranslation(['expenses', 'common'])
  const dateLine = useDateLine(expense)
  return (
    <li data-testid="expense-row" data-expense-id={expense.id} className="group">
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div className="flex items-center transition-colors duration-150 has-[button:first-child:active]:bg-accent lg:hover:bg-accent/50">
            <button
              type="button"
              onClick={() => {
                onEdit(expense)
              }}
              className={cn(
                'flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 text-left outline-none select-none',
                'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset lg:min-h-14 lg:py-2',
                ROW_GRID,
              )}
            >
              {/* lg:contents: name and date become two grid columns. */}
              <span className="min-w-0 flex-1 lg:contents">
                <ExpenseName expense={expense} />
                <span className="mt-0.5 block truncate text-sm text-muted-foreground lg:mt-0">
                  {dateLine}
                  {count !== undefined && ` · ${t('list.occurrences', { count })}`}
                </span>
              </span>
              <MoneyText
                cents={expense.amountCents * (count ?? 1)}
                peek={false}
                className="shrink-0 text-right text-[0.9375rem] font-medium"
              />
            </button>
            <button
              type="button"
              aria-label={t('list.delete')}
              title={t('list.delete')}
              onClick={() => {
                onDelete(expense)
              }}
              className="pressable mr-1 grid size-11 shrink-0 place-items-center rounded-full text-destructive outline-none hover:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-ring lg:mr-2"
            >
              <Trash2 className="size-[1.125rem]" aria-hidden="true" />
            </button>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent aria-label={t('list.actions', { name: expense.name })}>
          <ContextMenuItem
            onSelect={() => {
              onEdit(expense)
            }}
          >
            <Pencil aria-hidden="true" />
            {t('common:actions.edit')}
          </ContextMenuItem>
          <ContextMenuItem
            variant="destructive"
            onSelect={() => {
              onDelete(expense)
            }}
          >
            <Trash2 aria-hidden="true" />
            {t('common:actions.delete')}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    </li>
  )
}

function FeeRow({ expense }: { expense: Expense }) {
  const { t } = useTranslation('expenses')
  const dateLine = useDateLine(expense)
  return (
    <li
      data-testid="expense-row"
      data-expense-id={expense.id}
      data-fee=""
      className="py-2.5 pr-12 pl-4 lg:py-2 lg:pr-[3.25rem]"
    >
      <div className={cn('flex min-h-11 items-center gap-3', ROW_GRID)}>
        <span className="min-w-0 flex-1 lg:contents">
          <ExpenseName expense={expense} />
          <span className="mt-0.5 block truncate text-sm text-muted-foreground lg:mt-0">
            {dateLine}
          </span>
        </span>
        <MoneyText
          cents={expense.amountCents}
          className="shrink-0 text-right text-[0.9375rem] font-medium"
        />
      </div>
      <p className="mt-1 flex items-start gap-1.5 text-[0.8125rem] leading-snug text-muted-foreground">
        <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        {t('list.feeNote')}
      </p>
    </li>
  )
}
