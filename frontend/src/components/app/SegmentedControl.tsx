import type { LucideIcon } from 'lucide-react'
import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui'
import { cn } from '@/lib/cn'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: LucideIcon
  /** Accessible name when the visible label is abbreviated (e.g. weekday initials). */
  ariaLabel?: string
}

interface SegmentedControlProps<T extends string> {
  value: T
  onValueChange: (value: T) => void
  options: readonly SegmentedOption<T>[]
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
  className?: string
  size?: 'md' | 'sm'
}

/**
 * iOS-style segmented control (single choice, radio semantics) with a sliding thumb.
 * The thumb moves with `transform` only (220ms, ease-out); no motion when reduced.
 */
export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  className,
  size = 'md',
  ...aria
}: SegmentedControlProps<T>) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  )

  return (
    <ToggleGroupPrimitive.Root
      type="single"
      value={value}
      onValueChange={(next) => {
        // Radix allows deselecting; a segmented control always has one value.
        if (next) onValueChange(next as T)
      }}
      className={cn(
        'relative isolate grid w-full auto-cols-fr grid-flow-col rounded-xl bg-muted p-1 ring-1 ring-border ring-inset',
        className,
      )}
      {...aria}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-1 left-1 -z-10 rounded-[0.625rem] bg-card shadow-card ring-1 ring-border transition-transform duration-[220ms] ease-out motion-reduce:transition-none"
        style={{
          width: `calc((100% - 0.5rem) / ${options.length})`,
          transform: `translateX(${index * 100}%)`,
        }}
      />
      {options.map((option) => {
        const Icon = option.icon
        const active = option.value === value
        return (
          <ToggleGroupPrimitive.Item
            key={option.value}
            value={option.value}
            aria-label={option.ariaLabel}
            className={cn(
              'pressable inline-flex min-w-0 items-center justify-center gap-1.5 rounded-[0.625rem] px-3 font-medium transition-colors duration-150 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring',
              size === 'md' ? 'h-10 text-[0.9375rem]' : 'h-8 text-sm',
              active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
            <span className="truncate">{option.label}</span>
          </ToggleGroupPrimitive.Item>
        )
      })}
    </ToggleGroupPrimitive.Root>
  )
}
