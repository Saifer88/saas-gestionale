/**
 * Grouped-form building blocks for the client editors (iOS `Form` sections: uppercase
 * header, card, muted footer).
 */
import { ChevronDown } from 'lucide-react'
import { useId, type ComponentProps, type ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/cn'

interface FormSectionProps {
  title?: string
  footer?: ReactNode
  /** Replaces the footer with an error (red, announced). */
  error?: string | null
  children: ReactNode
  className?: string
}

export function FormSection({ title, footer, error, children, className }: FormSectionProps) {
  const id = useId()
  return (
    <section aria-labelledby={title ? id : undefined} className={cn('space-y-2', className)}>
      {title && (
        <h3
          id={id}
          className="px-1 text-[0.8125rem] font-semibold tracking-wide text-muted-foreground uppercase"
        >
          {title}
        </h3>
      )}
      <div className="divide-y rounded-2xl border bg-card shadow-card">{children}</div>
      {error ? (
        <p role="alert" className="px-1 text-sm leading-snug font-medium text-destructive">
          {error}
        </p>
      ) : (
        footer && <p className="px-1 text-sm leading-snug text-muted-foreground">{footer}</p>
      )}
    </section>
  )
}

interface FieldProps {
  label: string
  htmlFor: string
  error?: string | null
  errorId?: string
  hint?: ReactNode
  children: ReactNode
  className?: string
}

/** Label above the control, inline error under it. */
export function Field({ label, htmlFor, error, errorId, hint, children, className }: FieldProps) {
  return (
    <div className={cn('space-y-2 px-4 py-3', className)}>
      <Label htmlFor={htmlFor} className="leading-snug">
        {label}
      </Label>
      {children}
      {error && (
        <p id={errorId} className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      {hint && !error && <div className="text-sm text-muted-foreground">{hint}</div>}
    </div>
  )
}

interface SwitchRowProps {
  label: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  className?: string
}

/** A full-width row with a label and an iOS-size switch (the whole row is the label). */
export function SwitchRow({ label, checked, onCheckedChange, className }: SwitchRowProps) {
  const id = useId()
  return (
    <div className={cn('flex min-h-14 items-center justify-between gap-4 px-4 py-2', className)}>
      <Label htmlFor={id} className="flex-1 cursor-pointer py-1 text-[0.9375rem] leading-snug">
        {label}
      </Label>
      <Switch id={id} size="lg" checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  )
}

/** Native `<select>`: the platform picker on phones (iOS wheel, Android sheet). */
export function NativeSelect({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <div className="relative">
      <select
        className={cn(
          'h-11 w-full appearance-none rounded-xl border border-input bg-card py-1 pr-10 pl-3.5 text-base shadow-xs transition-[color,border-color,box-shadow] duration-150 outline-none dark:bg-muted',
          'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
          'disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
    </div>
  )
}
