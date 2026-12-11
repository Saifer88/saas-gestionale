import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { formatCents } from '@/lib/money'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { AMOUNT_MASK, PEEK_MS } from '@/privacy/privacy'
import { useAmountsHidden } from '@/privacy/usePrivacy'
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
  animate?: boolean
  wholeEuros?: boolean
  /** Prefix `+` on positive amounts (history entries). */
  signed?: boolean
  /** Show the absolute value (sign carried by a label, e.g. "Da saldare"). */
  absolute?: boolean
  /** `auto`: positive/negative tint from the sign. */
  tone?: Tone | 'auto'
  /**
   * While hidden, tapping the mask reveals this amount for a few seconds. Pass `false` when the
   * amount sits inside a link/button (a nested button is invalid and would swallow the click of
   * the row): the mask is then plain text and the row keeps its own action.
   */
  peek?: boolean
  /**
   * Always shown, even while amounts are hidden. Only for values that reveal nothing about the
   * studio (e.g. the conversion table: hypothetical gross amounts and their net).
   */
  unmasked?: boolean
  className?: string
}
/**
 * An amount in cents, always with tabular figures. The single place that renders amounts: while
 * the privacy mode hides them, the real value never reaches the DOM (a mask with the accessible
 * name "Importo nascosto" is rendered instead).
 */
export function MoneyText({
  cents,
  animate,
  wholeEuros,
  signed,
  absolute,
  tone = 'default',
  peek = true,
  unmasked = false,
  className,
}: MoneyTextProps) {
  const hidden = useAmountsHidden() && !unmasked
  if (!hidden) {
    return (
      <VisibleAmount
        cents={cents}
        animate={animate}
        wholeEuros={wholeEuros}
        signed={signed}
        absolute={absolute}
        tone={tone}
        className={className}
      />
    )
  }
  // The sign/tint would leak the direction of the amount: neutral while hidden.
  const maskTone: Tone = tone === 'auto' ? 'muted' : tone
  return peek ? (
    <PeekableMask
      cents={cents}
      wholeEuros={wholeEuros}
      signed={signed}
      absolute={absolute}
      tone={maskTone}
      className={className}
    />
  ) : (
    <MaskedAmount tone={maskTone} className={className} />
  )
}
type RenderProps = Pick<
  MoneyTextProps,
  'cents' | 'wholeEuros' | 'signed' | 'absolute' | 'className'
> & {
  tone: Tone | 'auto'
}
function formatAmount(
  {
    cents,
    signed,
    absolute,
    wholeEuros,
  }: Pick<RenderProps, 'cents' | 'signed' | 'absolute' | 'wholeEuros'>,
  locale: string,
) {
  const value = absolute ? Math.abs(cents) : cents
  return `${signed && value > 0 ? '+' : ''}${formatCents(value, locale, wholeEuros ? 0 : 2)}`
}
function resolveTone(tone: Tone | 'auto', cents: number): Tone {
  return tone === 'auto' ? (cents > 0 ? 'positive' : cents < 0 ? 'negative' : 'muted') : tone
}
function CountingAmount({ props, locale }: { props: RenderProps; locale: string }) {
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)')
  const current = useRef(0)
  const [shown, setShown] = useState(0)
  const target = props.cents
  useLayoutEffect(() => {
    if (!motion) {
      current.current = target
      const frame = requestAnimationFrame(() => setShown(target))
      return () => cancelAnimationFrame(frame)
    }
    const from = current.current
    if (from === target) {
      const frame = requestAnimationFrame(() => setShown(target))
      return () => cancelAnimationFrame(frame)
    }
    const start = performance.now()
    let frame: number
    function tick(now: number) {
      const progress = Math.min(1, Math.max(0, (now - start) / 200))
      current.current = Math.round(target + (from - target) * (1 - progress) ** 2)
      setShown(current.current)
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, motion])
  const final = formatAmount(props, locale)
  if (!motion || shown === target) return <>{final}</>
  return (
    <span className="inline-grid">
      <span className="col-start-1 row-start-1 opacity-0">{final}</span>
      <span aria-hidden="true" className="col-start-1 row-start-1 text-right">
        {formatAmount({ ...props, cents: shown }, locale)}
      </span>
    </span>
  )
}
function VisibleAmount(props: RenderProps & { animate?: boolean }) {
  const locale = useLocale()
  return (
    <span
      className={cn(
        'tabular whitespace-nowrap',
        tones[resolveTone(props.tone, props.cents)],
        props.className,
      )}
    >
      {props.animate ? (
        <CountingAmount props={props} locale={locale} />
      ) : (
        formatAmount(props, locale)
      )}
    </span>
  )
}
/** Non-interactive mask (inside links/buttons). */
function MaskedAmount({ tone, className }: { tone: Tone; className?: string }) {
  const { t } = useTranslation()
  return (
    <span
      role="img"
      aria-label={t('privacy.hiddenAmount')}
      data-testid="amount-mask"
      className={cn('tabular whitespace-nowrap', tones[tone], className)}
    >
      <span aria-hidden="true">{AMOUNT_MASK}</span>
    </span>
  )
}
/**
 * The mask as a button: press to see this amount for {@link PEEK_MS}, press again (or wait) to
 * hide it. The global toggle is untouched.
 */
function PeekableMask(props: RenderProps & { tone: Tone }) {
  const { t } = useTranslation()
  const locale = useLocale()
  const [peeking, setPeeking] = useState(false)
  useEffect(() => {
    if (!peeking) return
    const timer = window.setTimeout(() => {
      setPeeking(false)
    }, PEEK_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [peeking])
  return (
    <button
      type="button"
      data-testid={peeking ? 'amount-peek' : 'amount-mask'}
      aria-label={peeking ? undefined : t('privacy.hiddenAmount')}
      title={peeking ? undefined : t('privacy.peekHint')}
      onClick={() => {
        setPeeking((value) => !value)
      }}
      className={cn(
        'tabular relative cursor-pointer rounded-sm whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring',
        // Enlarged hit area (the text line is ~20px) without changing the layout.
        "after:absolute after:inset-x-0 after:-inset-y-2.5 after:content-['']",
        tones[props.tone],
        props.className,
      )}
    >
      {peeking ? formatAmount(props, locale) : <span aria-hidden="true">{AMOUNT_MASK}</span>}
    </button>
  )
}
