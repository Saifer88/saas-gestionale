import { Archive, ChevronRight, Phone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { ClientSummary } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import { cn } from '@/lib/cn'
import { ClientAvatar } from './ClientAvatar'
import { fullName } from './domain/search'

/** Marks detail entries opened from the list, so "back" can pop instead of pushing. */
const LIST_STATE = { fromList: true }

interface ClientRowProps {
  client: ClientSummary
  to: string
  selected?: boolean
  /** Route fade (mobile: list → detail is a page change). */
  viewTransition?: boolean
}

/** One row of the Clienti list: Swift `ClientsView` row. */
export function ClientRow({ client, to, selected = false, viewTransition }: ClientRowProps) {
  const { t } = useTranslation('clients')
  const due = client.balanceCents > 0
  return (
    <li className="group">
      <Link
        to={to}
        state={LIST_STATE}
        viewTransition={viewTransition}
        aria-current={selected ? 'page' : undefined}
        data-testid="client-row"
        className={cn(
          'flex items-center gap-3 pl-4 outline-none select-none',
          'transition-colors duration-150 active:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          'relative lg:mx-2 lg:rounded-xl lg:pl-3 lg:hover:bg-accent/60',
          // Selected (desktop split): accent surface + primary bar; keeps every text AA.
          selected &&
            'lg:bg-accent lg:hover:bg-accent lg:before:absolute lg:before:inset-y-3 lg:before:left-0 lg:before:w-[3px] lg:before:rounded-full lg:before:bg-primary',
        )}
      >
        <ClientAvatar
          firstName={client.firstName}
          lastName={client.lastName}
          archived={client.archived}
        />
        <div className="flex min-h-[4.25rem] min-w-0 flex-1 items-center gap-3 border-b py-2.5 pr-4 group-last:border-b-0 lg:min-h-16 lg:border-b-0 lg:pr-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[1.0625rem] leading-snug font-medium lg:text-[0.9375rem]">
              {fullName(client)}
            </p>
            {client.phone ? (
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-muted-foreground">
                <Phone className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="tabular truncate">{client.phone}</span>
              </p>
            ) : client.email ? (
              <p className="mt-0.5 truncate text-sm text-muted-foreground">{client.email}</p>
            ) : null}
          </div>
          {due && (
            <span className="flex shrink-0 flex-col items-end gap-0.5">
              <MoneyText
                cents={client.balanceCents}
                peek={false}
                tone="warning"
                className="text-[0.9375rem] font-semibold"
              />
              <span className="text-xs text-muted-foreground">{t('list.due')}</span>
            </span>
          )}
          {client.archived && (
            <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
              <Archive className="size-3.5" aria-hidden="true" />
              {t('list.archived')}
            </span>
          )}
          <ChevronRight
            className="size-4 shrink-0 text-muted-foreground/70 lg:hidden"
            aria-hidden="true"
          />
        </div>
      </Link>
    </li>
  )
}
