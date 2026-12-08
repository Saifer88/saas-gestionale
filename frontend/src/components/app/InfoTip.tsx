import { Info } from 'lucide-react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'

export type TipOperator = '+' | '−' | '×' | '='

/** One row of the explanation: operator, description, value (an amount or a formula). */
export interface TipRow {
  op?: TipOperator
  label: ReactNode
  /** Amounts must be `<MoneyText peek={false} />` so they are masked in privacy mode. */
  value?: ReactNode
}

interface InfoTipProps {
  /** Accessible name of the trigger, e.g. "Come si calcola: Bianco". */
  label: string
  /** Heading of the popover (the dialog name). */
  title: string
  /**
   * Visible trigger content (e.g. a figure that explains itself). Without it the trigger is an
   * "i" icon button.
   */
  children?: ReactNode
  className?: string
  /** Test id of the trigger. */
  testId?: string
}

type InfoTipContent =
  { rows: TipRow[]; description?: never } | { description: ReactNode; rows?: never }

const CLOSE_DELAY_MS = 120

/**
 * Explanation popover (Swift `HoverTooltip`): opens on tap/click, on keyboard focus, and on
 * hover with a mouse; closes with Escape, an outside tap or a second tap. Unlike a tooltip it
 * works on touch screens and can explain a calculation or a section in plain language.
 */
export function InfoTip({
  label,
  title,
  rows,
  description,
  children,
  className,
  testId,
}: InfoTipProps & InfoTipContent) {
  const { t } = useTranslation('overview')
  const [open, setOpen] = useState(false)
  const pinned = useRef(false)
  const timer = useRef<number | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const cancelClose = () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
  }
  const scheduleClose = () => {
    cancelClose()
    timer.current = window.setTimeout(() => {
      if (!pinned.current) setOpen(false)
    }, CLOSE_DELAY_MS)
  }
  useEffect(() => cancelClose, [])

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      data-testid={testId}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={children ? undefined : label}
      onClick={(event) => {
        // Own toggle: a click after a hover-open pins the popover instead of closing it.
        event.preventDefault()
        cancelClose()
        if (open && pinned.current) {
          pinned.current = false
          setOpen(false)
        } else {
          pinned.current = true
          setOpen(true)
        }
      }}
      onPointerEnter={(event) => {
        if (event.pointerType !== 'mouse') return
        cancelClose()
        setOpen(true)
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse' && !pinned.current) scheduleClose()
      }}
      onFocus={(event) => {
        let keyboard = false
        try {
          keyboard = event.currentTarget.matches(':focus-visible')
        } catch {
          // old engines without :focus-visible: open on click/Enter only
        }
        if (keyboard) setOpen(true)
      }}
      onBlur={() => {
        // Keyboard: the next trigger may open at once, so this one closes without delay.
        if (!pinned.current) {
          cancelClose()
          setOpen(false)
        }
      }}
      className={cn(
        'pressable relative inline-flex cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
        // 44×44 hit area without growing the layout.
        "after:absolute after:-inset-2 after:content-['']",
        children ? 'min-h-6 underline decoration-dotted underline-offset-4' : 'size-6',
        className,
      )}
    >
      {children ? (
        <>
          {children}
          <span className="sr-only">{`, ${label}`}</span>
        </>
      ) : (
        <Info className="size-4" strokeWidth={1.9} aria-hidden="true" />
      )}
    </button>
  )

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          pinned.current = false
          setOpen(false)
        }
      }}
    >
      <PopoverPrimitive.Anchor asChild>{trigger}</PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          aria-label={title}
          side="bottom"
          align="center"
          sideOffset={8}
          collisionPadding={12}
          // The popover never takes the focus: the trigger keeps it (keyboard and screen readers
          // read the content through `aria-describedby`/the dialog name; Escape closes).
          // Pressing the trigger is not an "outside" interaction: its own click toggles.
          onInteractOutside={(event) => {
            if (event.target instanceof Node && triggerRef.current?.contains(event.target)) {
              event.preventDefault()
            }
          }}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
          }}
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') cancelClose()
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse' && !pinned.current) scheduleClose()
          }}
          data-testid="info-tip-content"
          className="z-50 w-[min(22rem,calc(100vw-1.5rem))] rounded-xl border bg-popover p-3 text-popover-foreground shadow-float outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none"
        >
          {rows ? (
            <table className="w-full border-collapse text-sm">
              <caption className="pb-2 text-left text-[0.9375rem] font-semibold">{title}</caption>
              <thead className="sr-only">
                <tr>
                  <th scope="col">{t('tip.operation')}</th>
                  <th scope="col">{t('tip.item')}</th>
                  <th scope="col">{t('tip.value')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr
                    key={index}
                    className={cn('align-baseline', row.op === '=' && 'border-t font-semibold')}
                  >
                    <td className="w-6 py-1 pr-1 text-center text-muted-foreground">
                      {row.op && (
                        <>
                          <span aria-hidden="true">{row.op}</span>
                          <span className="sr-only">{t(`tip.operators.${row.op}`)}</span>
                        </>
                      )}
                    </td>
                    <th scope="row" className="py-1 pr-3 text-left font-[inherit]">
                      {row.label}
                    </th>
                    <td className="py-1 text-right tabular">{row.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <>
              <p className="pb-2 text-[0.9375rem] font-semibold">{title}</p>
              <p className="text-sm">{description}</p>
            </>
          )}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
