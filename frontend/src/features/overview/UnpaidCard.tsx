import { CircleAlert } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { Overview, Uuid } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { CARD, SectionTitle } from './parts'
import { SettleSheet, type SettleTarget } from './SettleSheet'

const PREVIEW_SIZE = 3

export function UnpaidCard({
  unpaid,
  clientName,
}: {
  unpaid: Overview['unpaidByClient']
  clientName: (id: Uuid) => string | undefined
}) {
  const { t } = useTranslation('overview')
  const [target, setTarget] = useState<SettleTarget | null>(null)
  const [expanded, setExpanded] = useState(false)
  const total = unpaid.reduce((sum, row) => sum + row.totalCents, 0)
  return (
    <section aria-labelledby="overview-unpaid-title" data-testid="overview-unpaid">
      <SectionTitle id="overview-unpaid-title">
        <span className="flex items-center gap-1.5">
          <CircleAlert className="size-[1.125rem] text-destructive" aria-hidden="true" />
          {t('unpaid.title')}
        </span>
      </SectionTitle>
      <div className={cn(CARD, 'overflow-hidden')}>
        {unpaid.length === 0 ? (
          <p className="px-4 py-5 text-[0.9375rem] text-muted-foreground">{t('unpaid.empty')}</p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 border-b bg-muted/50 px-4 py-2.5">
              <div>
                <span className="block text-sm font-medium">{t('unpaid.total')}</span>
                <span className="text-sm text-muted-foreground">
                  {t('unpaid.countLabel', { count: unpaid.length })}
                </span>
              </div>
              <MoneyText
                cents={total}
                wholeEuros
                tone="negative"
                className="text-xl font-semibold"
              />
            </div>
            <ul id="overview-unpaid-list" className="divide-y">
              {(expanded ? unpaid : unpaid.slice(0, PREVIEW_SIZE)).map((row) => {
                const name = clientName(row.clientId) ?? t('unknownClient')
                return (
                  <li key={row.clientId} data-testid="overview-unpaid-row" className="px-4 py-2">
                    <div className="flex items-center justify-between gap-3">
                      <Link
                        to={`/clienti/${row.clientId}`}
                        viewTransition
                        className="min-w-0 truncate rounded-sm py-1 text-[0.9375rem] font-semibold hover:underline"
                      >
                        {name}
                      </Link>
                      <span>
                        <span className="sr-only">{t('unpaid.dueLabel')}: </span>
                        <MoneyText
                          cents={row.totalCents}
                          wholeEuros
                          tone="negative"
                          className="font-semibold"
                        />
                      </span>
                    </div>
                    {row.sessionCount > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-x-2">
                        <span className="text-sm text-muted-foreground">
                          {t('unpaid.lessons', { count: row.sessionCount })}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          className="my-0.5 min-h-11 rounded-xl px-3"
                          data-testid="overview-settle"
                          onClick={() => setTarget({ clientId: row.clientId, name })}
                        >
                          {t('unpaid.settle.button')}
                          <MoneyText cents={row.lessonCents} peek={false} />
                          <span className="sr-only">{t('unpaid.forClient', { name })}</span>
                        </Button>
                      </div>
                    )}
                    {row.packageCount > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-x-2">
                        <span className="text-sm text-muted-foreground">
                          {t('unpaid.packages', { count: row.packageCount })}
                          {row.sessionCount > 0 && (
                            <>
                              {' '}
                              · <MoneyText cents={row.packageCents} wholeEuros />
                            </>
                          )}
                        </span>
                        <Button asChild variant="link" className="min-h-11 px-1">
                          <Link to={`/pacchetti?cliente=${row.clientId}`}>
                            {t('unpaid.managePackages')}
                            <span className="sr-only">{t('unpaid.forClient', { name })}</span>
                          </Link>
                        </Button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            {unpaid.length > PREVIEW_SIZE && (
              <Button
                type="button"
                variant="ghost"
                className="h-11 w-full rounded-none border-t"
                aria-expanded={expanded}
                aria-controls="overview-unpaid-list"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? t('unpaid.showLess') : t('unpaid.showAll', { count: unpaid.length })}
              </Button>
            )}
          </>
        )}
      </div>
      <SettleSheet target={target} onClose={() => setTarget(null)} />
    </section>
  )
}
