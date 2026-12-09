/**
 * Grouped-form building blocks for the client editors (iOS `Form` sections: uppercase
 * header, card, muted footer).
 */
import {
  Children,
  isValidElement,
  useId,
  type ChangeEvent,
  type ComponentProps,
  type ReactNode,
} from 'react'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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

interface SelectOption {
  value: string
  label: ReactNode
  /** Accessible/typeahead text of the item. */
  text: string
  disabled: boolean
}

function nodeText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeText).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeText(node.props.children)
  return ''
}

/** The `<option>` children (also inside fragments, arrays and `<optgroup>`), in order. */
function collectOptions(children: ReactNode): SelectOption[] {
  const options: SelectOption[] = []
  Children.forEach(children, (child) => {
    if (!isValidElement<{ value?: unknown; disabled?: boolean; children?: ReactNode }>(child))
      return
    if (child.type === 'option') {
      const { value, disabled, children: label } = child.props
      options.push({
        value:
          typeof value === 'string' || typeof value === 'number' ? String(value) : nodeText(label),
        label,
        text: nodeText(label),
        disabled: !!disabled,
      })
    } else {
      options.push(...collectOptions(child.props.children))
    }
  })
  return options
}

/** Radix Select items cannot have the empty value: an enabled `<option value="">` maps to it. */
const EMPTY = '\u0000empty'

type FormSelectProps = Omit<ComponentProps<'select'>, 'value' | 'defaultValue' | 'multiple'> & {
  value: string
}

/**
 * Single-choice field with the API of a controlled `<select>` (`value`, `onChange` reading
 * `event.target.value`, `<option>` children), drawn by the app with Radix Select instead of the
 * browser: the list opens under the field in every browser, desktop mobile emulation included
 * (the native popup there appears scaled at the top-left of the viewport).
 *
 * - `<option value="" disabled>` is the placeholder (shown muted, not selectable);
 * - an enabled `<option value="">` ("No", "Tutti gli stati") is a normal item;
 * - `id`, `aria-*`, `disabled` and `title` go on the trigger, so `<label htmlFor>` names it.
 */
export function FormSelect({
  value,
  onChange,
  children,
  className,
  disabled,
  name,
  required,
  id,
  ...triggerProps
}: FormSelectProps) {
  const options = collectOptions(children)
  const placeholder = options.find((option) => option.value === '' && option.disabled)
  const items = options.filter((option) => !(option.value === '' && option.disabled))
  const hasEmptyItem = items.some((option) => option.value === '')
  const toRadix = (v: string) => (v === '' ? EMPTY : v)
  const radixValue = value === '' && !hasEmptyItem ? '' : toRadix(value)

  return (
    <Select
      value={radixValue}
      disabled={disabled}
      name={name}
      required={required}
      onValueChange={(next) => {
        const native = next === EMPTY ? '' : next
        // Same shape the callers read from a native change event.
        const target = { value: native, name: name ?? '' }
        onChange?.({ target, currentTarget: target } as unknown as ChangeEvent<HTMLSelectElement>)
      }}
    >
      <SelectTrigger
        id={id}
        // Current value of the field, as a native select's `value` would be (tests, debugging).
        data-value={value}
        {...(triggerProps as ComponentProps<typeof SelectTrigger>)}
        className={cn(
          'h-11 w-full rounded-xl bg-card pr-3.5 pl-3.5 text-base data-[size=default]:h-11 dark:bg-muted dark:hover:bg-muted',
          'transition-[color,border-color,box-shadow] duration-150 [&>svg]:opacity-100 [&>svg]:text-muted-foreground',
          className,
        )}
      >
        <SelectValue placeholder={placeholder?.label} />
      </SelectTrigger>
      <SelectContent className="max-h-[min(var(--radix-select-content-available-height),22rem)]">
        {items.map((option) => (
          <SelectItem
            key={option.value === '' ? EMPTY : option.value}
            value={toRadix(option.value)}
            textValue={option.text}
            disabled={option.disabled}
            data-value={option.value}
            className="min-h-11 py-2 text-base lg:min-h-9 lg:text-sm"
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
