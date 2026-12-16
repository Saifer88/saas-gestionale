import type { LessonPackage } from '@/api/types'
import { cn } from '@/lib/cn'
import { lessonCounts, lessonSlots, type LessonSlot } from './domain/status'
import { useTranslation } from 'react-i18next'

/** Above this many lessons the squares stop being readable: legend only (or nothing). */
const MAX_SQUARES = { sm: 20, md: 60 } as const

/**
 * App-wide convention for package lessons (tokens in globals.css): solid blue = completed,
 * blue outline on a blue tint = booked, white = available. Bookings over the capacity are
 * an amber "+N" next to the squares, never squares: the squares are the package.
 * Fill level differs too (full, tinted, empty), so it is not hue alone.
 */
const SQUARE: Record<Exclude<LessonSlot, 'over'>, string> = {
  done: 'bg-lesson-done',
  booked: 'border-[1.5px] border-lesson-done bg-lesson-booked',
  free: 'border border-input bg-lesson-free',
}

type PackageLessons = Pick<LessonPackage, 'kind' | 'capacity' | 'usedCredits' | 'bookedCredits'>

/**
 * One square per lesson of a LESSONS package, completed first, five per row in agenda cards and ten elsewhere. `sm` (agenda
 * cards, before the lessons-left badge): visual only, the badge carries the counts as text. `md` adds a legend with the counts,
 * which is what screen readers get. Nothing for TIME packages.
 */
export function PackageUsageGrid({
  pkg,
  size = 'sm',
  current = null,
  legend = true,
  className,
}: {
  pkg: PackageLessons | null
  size?: 'sm' | 'md'
  /** Index of the lesson being looked at (see `lessonIndex`): enlarged and ringed. */
  current?: number | null
  /** `md` only: counts per kind under the squares. Off when the row already shows the residue. */
  legend?: boolean
  className?: string
}) {
  const { t } = useTranslation('packages')
  const slots = pkg ? lessonSlots(pkg) : null
  if (!slots || slots.length === 0) return null
  // Squares are the package; bookings beyond it are a "+N", not squares of their own.
  const lessons = slots.filter((slot) => slot !== 'over')
  const over = slots.length - lessons.length
  const squares = lessons.length > 0 && lessons.length <= MAX_SQUARES[size] && (
    <span
      aria-hidden="true"
      data-testid="package-usage"
      className={cn(
        // Rows of five in agenda cards (tight), of ten elsewhere: countable at a glance.
        'flex flex-wrap',
        size === 'sm' ? 'max-w-[calc(3.125rem+12px)] gap-[3px]' : 'max-w-[11rem] gap-1',
      )}
    >
      {lessons.map((slot, index) => (
        <span
          key={index}
          data-slot={slot}
          data-current={index === current || undefined}
          className={cn(
            'shrink-0',
            size === 'sm' ? 'size-2.5 rounded-[2px]' : 'size-3.5 rounded-[3px]',
            SQUARE[slot],
            // Lifted over its neighbours (transform: the grid does not move) with a neutral ring:
            // not the accent, which already means "planned" on the card, nor a lesson colour.
            index === current &&
              'relative z-10 scale-[1.3] outline-2 outline-offset-1 outline-foreground',
          )}
        />
      ))}
    </span>
  )
  if (size === 'sm' || !legend) {
    if (!squares && over === 0) return null
    return (
      <span aria-hidden="true" className={cn('inline-flex items-center gap-1', className)}>
        {squares}
        {over > 0 && (
          <span data-testid="package-over" className="text-xs font-semibold text-warning tabular-nums">
            +{over}
          </span>
        )}
      </span>
    )
  }
  return (
    <span className={cn('block space-y-1.5', className)}>
      {squares}
      <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
        {lessonCounts(slots).map(({ kind, count }) =>
          kind === 'over' ? (
            <span key={kind} className="font-medium text-warning">
              +{t(`usage.${kind}`, { count })}
            </span>
          ) : (
            <span key={kind} className="inline-flex items-center gap-1">
              <span aria-hidden="true" className={cn('size-2.5 rounded-[2px]', SQUARE[kind])} />
              {t(`usage.${kind}`, { count })}
            </span>
          ),
        )}
      </span>
    </span>
  )
}
