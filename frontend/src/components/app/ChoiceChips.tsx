import { cn } from '@/lib/cn'

export interface ChoiceChip<T extends string | number> {
  value: T
  label: string
  /** Accessible name when the visible label is abbreviated. */
  ariaLabel?: string
  disabled?: boolean
}

interface ChoiceChipsProps<T extends string | number> {
  options: readonly ChoiceChip<T>[]
  /** The chosen chip, or `null` when none matches (e.g. a manual time). */
  value: T | null
  onChange: (value: T) => void
  'aria-label'?: string
  'aria-labelledby'?: string
  /** Minimum chip width of the wrapping grid. */
  minWidth?: string
  className?: string
}

/**
 * Single-select chip grid (toggle buttons with `aria-pressed`): Swift quick days/hours and the
 * package capacity shortcuts. Choosing the current chip again keeps it chosen.
 */
export function ChoiceChips<T extends string | number>({
  options,
  value,
  onChange,
  minWidth = '4.5rem',
  className,
  ...aria
}: ChoiceChipsProps<T>) {
  return (
    <div
      role="group"
      {...aria}
      className={cn('grid gap-2', className)}
      style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${minWidth}, 1fr))` }}
    >
      {options.map((option) => {
        const pressed = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={pressed}
            aria-label={option.ariaLabel}
            disabled={option.disabled}
            onClick={() => {
              onChange(option.value)
            }}
            className={cn(
              'pressable h-11 truncate rounded-xl border px-3 text-[0.9375rem] font-medium tabular-nums transition-[background-color,border-color,color] duration-150 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
              pressed
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-input bg-card text-foreground hover:bg-accent dark:bg-muted',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
