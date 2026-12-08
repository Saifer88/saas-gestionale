import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { InfoTip } from '@/components/app/InfoTip'
import { MoneyText } from '@/components/app/MoneyText'

/** Same card surface as every other screen. */
export const CARD = 'rounded-2xl border bg-card shadow-card'

interface SectionHelp {
  title: string
  description: ReactNode
}

export function OverviewHelp({ section, title, description }: SectionHelp & { section: string }) {
  const { t } = useTranslation('overview')
  return (
    <InfoTip
      label={t('tip.sectionLabel', { section })}
      title={title}
      description={description}
      className="size-7 shrink-0"
    />
  )
}

export function SectionTitle({
  id,
  children,
  trailing,
  help,
}: ({ children: string; help?: SectionHelp } | { children: ReactNode; help?: never }) & {
  id: string
  trailing?: ReactNode
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-1 pb-2">
      <div className="flex min-w-0 items-center gap-2">
        <h2 id={id} className="text-[1.0625rem] font-semibold">
          {children}
        </h2>
        {help && <OverviewHelp section={children} {...help} />}
      </div>
      {trailing}
    </div>
  )
}

interface Figure {
  key: string
  label: string
  cents: number
  link?: { to: string; label: string }
}

/** A group of labelled amounts as a two-column description list. */
export function FigureTiles({
  figures,
  testIdPrefix,
}: {
  figures: readonly Figure[]
  testIdPrefix: string
}) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2.5">
      {figures.map((figure) => (
        <div
          key={figure.key}
          data-testid={`${testIdPrefix}-${figure.key}`}
          className="min-w-0 rounded-xl bg-[color-mix(in_srgb,var(--primary)_9%,var(--card))] px-3 pt-2.5 pb-3"
        >
          <dt className="min-h-[2lh] text-sm text-muted-foreground">{figure.label}</dt>
          <dd className="mt-1 flex min-h-11 items-center text-xl font-semibold">
            {figure.link ? (
              <Link
                to={figure.link.to}
                className="inline-flex min-h-11 items-center underline underline-offset-4"
              >
                <span className="sr-only">{figure.link.label} </span>
                <MoneyText cents={figure.cents} peek={false} animate />
              </Link>
            ) : (
              <MoneyText cents={figure.cents} animate />
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
