import { Briefcase, Info, Landmark, Pencil, Trash2, UserRound } from 'lucide-react'
import { useRef, useState, type PointerEvent } from 'react'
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
import './swipe.css'

interface ExpenseRowProps {
  expense: Expense
  count?: number
  onEdit: (expense: Expense) => void
  onDelete: (expense: Expense) => void
  /** This row is swiped open (one at a time). */
  swiped?: boolean
  onSwipe?: (id: string | null) => void
  /** One-off hint: the row slides to show the delete action behind it. */
  peek?: boolean
}

/** Width of the delete action revealed by a left swipe. */
const ACTION_WIDTH = 88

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
 * editor on tap (deletion lives there) and have a context menu (right click / long press) with
 * Modifica/Elimina. Automatic fees are read-only.
 */
export function ExpenseRow(props: ExpenseRowProps) {
  return isAutomaticFee(props.expense) ? (
    <FeeRow expense={props.expense} />
  ) : (
    <ManualRow {...props} />
  )
}

/** Name and date: icon tile + two lines on phones, name | date grid columns from `lg`. */
const TEXT_GRID =
  'grid min-w-0 flex-1 grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-3 lg:contents'

function DateLine({ expense, count }: { expense: Expense; count?: number }) {
  const { t } = useTranslation('expenses')
  const dateLine = useDateLine(expense)
  return (
    <span className="col-start-2 mt-0.5 flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground lg:mt-0">
      {expense.kind === 'RECURRING' && (
        <span className="shrink-0 rounded-full bg-muted px-1.5 py-px text-[0.6875rem] font-medium text-foreground ring-1 ring-border">
          {t('list.monthly')}
        </span>
      )}
      <span className="truncate">
        {dateLine}
        {count !== undefined && ` · ${t('list.occurrences', { count })}`}
      </span>
    </span>
  )
}

function ExpenseName({ expense }: { expense: Expense }) {
  const { t } = useTranslation('expenses')
  const category = expense.taxPayment ? 'taxPayment' : expense.personal ? 'personal' : 'operative'
  const Icon =
    category === 'taxPayment' ? Landmark : category === 'personal' ? UserRound : Briefcase
  const label = t(`list.${category}`)
  return (
    <span className="contents lg:flex lg:min-w-0 lg:items-center lg:gap-1.5">
      <span
        role="img"
        aria-label={label}
        title={label}
        className={cn(
          'row-span-2 grid size-10 shrink-0 place-items-center rounded-xl lg:size-auto lg:rounded-none lg:bg-transparent',
          category === 'taxPayment' && 'bg-primary/10 text-primary',
          category === 'personal' && 'bg-personal/10 text-personal',
          category === 'operative' && 'bg-muted text-muted-foreground',
        )}
      >
        <Icon className="size-5 lg:size-4" aria-hidden="true" />
      </span>
      <span
        data-expense-name=""
        className="col-start-2 truncate text-[1.0625rem] leading-snug font-medium lg:text-[0.9375rem]"
      >
        {expense.name}
      </span>
    </span>
  )
}

function ManualRow({
  expense,
  count,
  onEdit,
  onDelete,
  swiped = false,
  onSwipe,
  peek = false,
}: ExpenseRowProps) {
  const { t } = useTranslation(['expenses', 'common'])
  const [dragOffset, setDragOffset] = useState<number | null>(null)
  const gesture = useRef<{ x: number; y: number; axis: 'x' | 'y' | null } | null>(null)
  const suppressClick = useRef(false)
  const base = swiped ? -ACTION_WIDTH : 0
  const offset = dragOffset ?? base

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch' || !onSwipe) return
    gesture.current = { x: event.clientX, y: event.clientY, axis: null }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current
    if (!current) return
    const dx = event.clientX - current.x
    const dy = event.clientY - current.y
    if (!current.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
      current.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      if (current.axis === 'x') event.currentTarget.setPointerCapture(event.pointerId)
    }
    if (current.axis === 'x') setDragOffset(Math.min(0, Math.max(-ACTION_WIDTH * 1.4, base + dx)))
  }
  const endGesture = () => {
    const current = gesture.current
    gesture.current = null
    if (current?.axis === 'x') {
      suppressClick.current = true
      onSwipe?.(offset < -ACTION_WIDTH / 2 ? expense.id : null)
    }
    setDragOffset(null)
  }

  const revealed = offset < 0 || peek
  return (
    <li data-testid="expense-row" data-expense-id={expense.id} className="relative overflow-hidden">
      {revealed &&
        (swiped ? (
          <button
            type="button"
            aria-label={t('list.swipeDelete', { name: expense.name })}
            onClick={() => {
              onSwipe?.(null)
              onDelete(expense)
            }}
            className="absolute inset-y-0 right-0 flex flex-col items-center justify-center gap-1 bg-destructive text-xs font-medium text-destructive-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            style={{ width: ACTION_WIDTH }}
          >
            <Trash2 className="size-5" aria-hidden="true" />
            {t('common:actions.delete')}
          </button>
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-y-0 right-0 flex flex-col items-center justify-center gap-1 bg-destructive text-xs font-medium text-destructive-foreground"
            style={{ width: ACTION_WIDTH }}
          >
            <Trash2 className="size-5" />
            {t('common:actions.delete')}
          </div>
        ))}
      <div
        data-testid="expense-row-content"
        className={cn(
          'relative touch-pan-y bg-card',
          dragOffset === null &&
            'transition-transform duration-200 ease-out motion-reduce:transition-none',
          peek && !swiped && 'motion-safe:animate-[expense-swipe-peek_1.6s_ease-in-out_0.6s_both]',
        )}
        style={offset ? { transform: `translateX(${offset}px)` } : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endGesture}
        onPointerCancel={() => {
          gesture.current = null
          setDragOffset(null)
        }}
        onClickCapture={(event) => {
          // A swipe ends with a click; an open row closes instead of opening the editor.
          if (suppressClick.current || swiped) {
            suppressClick.current = false
            event.preventDefault()
            event.stopPropagation()
            if (swiped) onSwipe?.(null)
          }
        }}
      >
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div className="flex items-center transition-colors duration-150 has-[button:first-child:active]:bg-accent lg:hover:bg-accent/50">
              <button
                type="button"
                onClick={() => {
                  onEdit(expense)
                }}
                className={cn(
                  'flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2.5 pr-4 pl-4 text-left outline-none select-none',
                  'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset lg:min-h-14 lg:py-2',
                  ROW_GRID,
                )}
              >
                <span className={TEXT_GRID}>
                  <ExpenseName expense={expense} />
                  <DateLine expense={expense} count={count} />
                </span>
                <MoneyText
                  cents={expense.amountCents * (count ?? 1)}
                  peek={false}
                  className="shrink-0 text-right text-[0.9375rem] font-semibold tabular-nums"
                />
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
      </div>
    </li>
  )
}

function FeeRow({ expense }: { expense: Expense }) {
  const { t } = useTranslation('expenses')
  return (
    <li
      data-testid="expense-row"
      data-expense-id={expense.id}
      data-fee=""
      className="py-2.5 pr-4 pl-4 lg:py-2"
    >
      <div className={cn('flex min-h-11 items-center gap-3', ROW_GRID)}>
        <span className={TEXT_GRID}>
          <ExpenseName expense={expense} />
          <DateLine expense={expense} />
        </span>
        <MoneyText
          cents={expense.amountCents}
          className="shrink-0 text-right text-[0.9375rem] font-semibold tabular-nums"
        />
      </div>
      <p className="mt-1 flex items-start gap-1.5 pl-[3.25rem] text-[0.8125rem] leading-snug text-muted-foreground lg:pl-0">
        <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        {t('list.feeNote')}
      </p>
    </li>
  )
}
