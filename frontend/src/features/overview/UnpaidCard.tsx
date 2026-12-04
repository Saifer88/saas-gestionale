import { CircleAlert } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { Overview } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import { Button } from '@/components/ui/button'
import type { AgendaLookups } from '@/features/agenda/useAgenda'
import { cn } from '@/lib/cn'
import { CARD, SectionTitle } from './parts'
import { SettleSheet, type SettleTarget } from './SettleSheet'

/**
 * Da incassare: unpaid completed single lessons and packages per client.
 * A real table (client, amount, action); the warning icon and the word
 * "Da incassare" carry the meaning, not the red amount alone.
 */
export function UnpaidCard({
  unpaid,
  lookups,
}: {
  unpaid: Overview['unpaidByClient']
  lookups: AgendaLookups
}) {
  const { t } = useTranslation('overview')
  const [target, setTarget] = useState<SettleTarget | null>(null)
  return (
    <section aria-labelledby="overview-unpaid-title" data-testid="overview-unpaid">
      <SectionTitle
        id="overview-unpaid-title"
        trailing={
          unpaid.length > 0 && (
            <span className="text-sm text-muted-foreground tabular">
              {t('unpaid.countLabel', { count: unpaid.length })}
            </span>
          )
        }
      >
        <span className="flex items-center gap-1.5">
          <CircleAlert className="size-[1.125rem] text-destructive" aria-hidden="true" />
          {t('unpaid.title')}
        </span>
      </SectionTitle>
      <div className={cn(CARD, 'overflow-hidden')}>
        {unpaid.length === 0 ? (
          <p className="px-4 py-5 text-[0.9375rem] text-muted-foreground">{t('unpaid.empty')}</p>
        ) : (
          <table className="w-full border-collapse">
            <caption className="sr-only">{t('unpaid.title')}</caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">{t('unpaid.client')}</th>
                <th scope="col">{t('unpaid.amount')}</th>
                <th scope="col">{t('unpaid.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {unpaid.map((row) => {
                const name = lookups.knownClientName(row.clientId) ?? t('unknownClient')
                return (
                  <tr key={row.clientId} data-testid="overview-unpaid-row">
                    <th scope="row" className="w-full max-w-0 p-0 text-left font-[inherit]">
                      <Link
                        to={`/clienti/${row.clientId}`}
                        viewTransition
                        className="pressable block min-h-14 px-4 py-2.5 transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                      >
                        <span className="block truncate text-[0.9375rem] font-medium">{name}</span>
                        <span className="block text-sm font-normal text-muted-foreground">
                          {row.sessionCount > 0
                            ? t('unpaid.lessons', { count: row.sessionCount })
                            : t('unpaid.packages')}
                        </span>
                      </Link>
                    </th>
                    <td className="py-2 text-right whitespace-nowrap">
                      <span className="sr-only">{t('unpaid.dueLabel')}: </span>
                      <MoneyText
                        cents={row.totalCents}
                        tone="negative"
                        className="text-[0.9375rem] font-semibold"
                      />
                    </td>
                    <td className="py-2 pr-3 pl-2 text-right">
                      {row.sessionCount === 0 ? (
                        <Button asChild variant="outline" className="h-11 rounded-xl px-3">
                          <Link to={`/pacchetti?cliente=${row.clientId}`}>
                            {t('unpaid.managePackages')}
                          </Link>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          className="h-11 min-w-[4.5rem] rounded-xl px-3"
                          data-testid="overview-settle"
                          aria-label={t('unpaid.settle.buttonLabel', { name })}
                          title={t('unpaid.settle.help', { name })}
                          onClick={() => {
                            setTarget({ clientId: row.clientId, name })
                          }}
                        >
                          {t('unpaid.settle.button')}
                        </Button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
      <SettleSheet
        target={target}
        lookups={lookups}
        onClose={() => {
          setTarget(null)
        }}
      />
    </section>
  )
}
