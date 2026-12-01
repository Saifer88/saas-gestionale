import { Minus, Plus } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'
import { cn } from '@/lib/cn'

interface DurationStepperProps {
  id: string
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  step: number
  /** Visible unit after the number (e.g. "min"). */
  suffix: string
  decreaseLabel: string
  increaseLabel: string
  invalid?: boolean
  describedBy?: string
  className?: string
}

/**
 * Swift `Stepper` for minutes: −/+ buttons (44px) that move to the previous/next multiple of
 * `step`, and a numeric field for typing. Typed values are committed on blur/Enter, clamped
 * into [min, max]; anything that is not a number reverts.
 */
export function DurationStepper({
  id,
  value,
  onChange,
  min,
  max,
  step,
  suffix,
  decreaseLabel,
  increaseLabel,
  invalid,
  describedBy,
  className,
}: DurationStepperProps) {
  const [text, setText] = useState<string | null>(null)

  const commit = () => {
    if (text === null) return
    const parsed = Number.parseInt(text, 10)
    setText(null)
    if (!Number.isFinite(parsed)) return
    const next = Math.min(max, Math.max(min, parsed))
    if (next !== value) onChange(next)
  }

  const stepBy = (direction: 1 | -1) => {
    const base = Math.floor(value / step) * step
    const target = direction > 0 ? base + step : value % step === 0 ? value - step : base
    onChange(Math.min(max, Math.max(min, target)))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      commit()
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      setText(null)
      stepBy(event.key === 'ArrowUp' ? 1 : -1)
    }
  }

  const buttonClass =
    'pressable grid size-11 shrink-0 place-items-center rounded-full text-link outline-none transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:text-muted-foreground disabled:opacity-50'

  return (
    <div
      className={cn(
        'flex h-11 w-fit items-center gap-1 rounded-full border border-input bg-card shadow-xs transition-[border-color,box-shadow] duration-150 dark:bg-muted',
        'has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-[3px] has-[input:focus-visible]:ring-ring/50',
        invalid && 'border-destructive',
        className,
      )}
    >
      <button
        type="button"
        className={buttonClass}
        aria-label={decreaseLabel}
        aria-controls={id}
        disabled={value <= min}
        onClick={() => {
          setText(null)
          stepBy(-1)
        }}
      >
        <Minus className="size-[1.125rem]" aria-hidden="true" />
      </button>
      <span className="flex items-baseline gap-1">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          enterKeyHint="done"
          value={text ?? String(value)}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => {
            setText(event.target.value.replace(/[^\d]/g, '').slice(0, 4))
          }}
          onBlur={commit}
          onKeyDown={onKeyDown}
          className="tabular min-w-0 bg-transparent text-center text-base font-medium outline-none"
          style={{ width: `${String(Math.max(2, (text ?? String(value)).length) + 0.5)}ch` }}
        />
        <span aria-hidden="true" className="text-sm text-muted-foreground">
          {suffix}
        </span>
      </span>
      <button
        type="button"
        className={buttonClass}
        aria-label={increaseLabel}
        aria-controls={id}
        disabled={value >= max}
        onClick={() => {
          setText(null)
          stepBy(1)
        }}
      >
        <Plus className="size-[1.125rem]" aria-hidden="true" />
      </button>
    </div>
  )
}
