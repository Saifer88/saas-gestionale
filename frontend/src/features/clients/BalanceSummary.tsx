import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { HistoryEntry } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import { Button } from '@/components/ui/button'
import { useLocale } from '@/i18n'
import { formatDateTime } from '@/lib/dates'
import { balanceKind } from './domain/balance'

const HISTORY_PREVIEW = 6

const historyTypes = ['lesson', 'payment', 'package'] as const
type HistoryType = (typeof historyTypes)[number]
function isHistoryType(value: string): value is HistoryType {
  return (historyTypes as readonly string[]).includes(value)
}

interface BalanceSummaryProps {
  balanceCents: number
  history: HistoryEntry[]
  unpaidLessonCount: number
}

/** Derived balance (“Da saldare” / “Credito cliente” / “Saldo in pari”) and its movements. */
export function BalanceSummary({ balanceCents, history, unpaidLessonCount }: BalanceSummaryProps) {
  const { t } = useTranslation('clients')
  const locale = useLocale()
  const [expanded, setExpanded] = useState(false)
  const kind = balanceKind(balanceCents)
  const entries = history.slice().sort((a, b) => b.date.localeCompare(a.date))
  const shown = expanded ? entries : entries.slice(0, HISTORY_PREVIEW)

  return (
    <div className="space-y-4">
      <div
        className="flex items-baseline justify-between gap-4 rounded-xl bg-muted px-4 py-3"
        data-testid="client-balance"
      >
        <div>
          <p className="text-[0.9375rem] font-medium">{t(`detail.balance.${kind}`)}</p>
          {unpaidLessonCount > 0 && (
            <p className="text-sm text-muted-foreground">
              {t('detail.balance.unpaidLessons', { count: unpaidLessonCount })}
            </p>
          )}
        </div>
        <MoneyText
          cents={balanceCents}
          absolute
          tone={kind === 'due' ? 'warning' : kind === 'credit' ? 'positive' : 'muted'}
          className="text-xl font-semibold"
        />
      </div>
      <div>
        <h4 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {t('detail.balance.history')}
        </h4>
        {entries.length === 0 ? (
          <p className="py-2 text-[0.9375rem] text-muted-foreground">
            {t('detail.balance.noHistory')}
          </p>
        ) : (
          <ul className="divide-y">
            {shown.map((entry, index) => (
              <li key={`${entry.date}-${index}`} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.9375rem]">
                    {entry.description ||
                      (isHistoryType(entry.type) ? t(`detail.balance.types.${entry.type}`) : '')}
                  </p>
                  <p className="tabular text-xs text-muted-foreground">
                    {formatDateTime(entry.date, locale)}
                  </p>
                </div>
                <MoneyText
                  cents={entry.amountCents}
                  signed
                  tone={entry.amountCents < 0 ? 'positive' : 'default'}
                  className="text-[0.9375rem] font-medium"
                />
              </li>
            ))}
          </ul>
        )}
        {entries.length > HISTORY_PREVIEW && (
          <Button
            variant="link"
            className="h-11 px-0"
            aria-expanded={expanded}
            onClick={() => {
              setExpanded((value) => !value)
            }}
          >
            {expanded
              ? t('detail.balance.showLess')
              : t('detail.balance.showAll', { n: entries.length })}
          </Button>
        )}
      </div>
    </div>
  )
}
