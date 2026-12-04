import type { ReactNode } from 'react'
import { MoneyText } from '@/components/app/MoneyText'
import { cn } from '@/lib/cn'

/** Same card surface as every other screen. */
export const CARD = 'rounded-2xl border bg-card shadow-card'

export function SectionTitle({
  id,
  children,
  trailing,
}: {
  id: string
  children: ReactNode
  trailing?: ReactNode
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-1 pb-2">
      <h2 id={id} className="text-[1.0625rem] font-semibold">
        {children}
      </h2>
      {trailing}
    </div>
  )
}

export interface Figure {
  key: string
  label: string
  cents: number
  /** Muted background (an estimate rather than a recorded figure). */
  muted?: boolean
}

/** A group of labelled amounts as a description list (2 columns on phones, 4 from `sm`). */
export function FigureTiles({
  figures,
  testIdPrefix,
  className,
}: {
  figures: readonly Figure[]
  testIdPrefix: string
  className?: string
}) {
  return (
    <dl className={cn('grid grid-cols-2 gap-2.5', className)}>
      {figures.map((figure) => (
        <div
          key={figure.key}
          data-testid={`${testIdPrefix}-${figure.key}`}
          className={cn(
            'min-w-0 rounded-xl px-3 pt-2.5 pb-3',
            figure.muted ? 'bg-muted' : 'bg-[color-mix(in_srgb,var(--primary)_9%,var(--card))]',
          )}
        >
          <dt className="text-sm text-muted-foreground">{figure.label}</dt>
          <dd className="mt-1 text-xl font-semibold">
            <MoneyText cents={figure.cents} animate />
          </dd>
        </div>
      ))}
    </dl>
  )
}
