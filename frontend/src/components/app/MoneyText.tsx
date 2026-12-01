import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { formatCents } from '@/lib/money'

type Tone = 'default' | 'muted' | 'positive' | 'negative' | 'warning' | 'primary'

const tones: Record<Tone, string> = {
  default: 'text-foreground',
  muted: 'text-muted-foreground',
  positive: 'text-success',
  negative: 'text-destructive',
  warning: 'text-warning',
  primary: 'text-link',
}

interface MoneyTextProps {
  cents: number
  /** Prefix `+` on positive amounts (history entries). */
  signed?: boolean
  /** Show the absolute value (sign carried by a label, e.g. "Da saldare"). */
  absolute?: boolean
  /** `auto`: positive/negative tint from the sign. */
  tone?: Tone | 'auto'
  className?: string
}

/** An amount in cents, always with tabular figures. */
export function MoneyText({
  cents,
  signed,
  absolute,
  tone = 'default',
  className,
}: MoneyTextProps) {
  const locale = useLocale()
  const value = absolute ? Math.abs(cents) : cents
  const text = `${signed && value > 0 ? '+' : ''}${formatCents(value, locale)}`
  const resolvedTone: Tone =
    tone === 'auto' ? (cents > 0 ? 'positive' : cents < 0 ? 'negative' : 'muted') : tone
  return (
    <span className={cn('tabular whitespace-nowrap', tones[resolvedTone], className)}>{text}</span>
  )
}
