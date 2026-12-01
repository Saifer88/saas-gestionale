import { EllipsisVertical, KeyRound, Pencil, Power, PowerOff } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { AdminAccount } from '@/api/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatDay } from '@/lib/dates'
import { cn } from '@/lib/cn'

/** Grid of the list on `lg`: shared with the column header in the page. */
export const ACCOUNT_COLUMNS = 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_9rem_12rem_2.75rem]'

interface AccountRowProps {
  account: AdminAccount
  /** The signed-in admin's own account: cannot be deactivated or reset here. */
  isSelf: boolean
  onEdit: (account: AdminAccount) => void
  onResetPassword: (account: AdminAccount) => void
  onDeactivate: (account: AdminAccount) => void
  onReactivate: (account: AdminAccount) => void
}

/**
 * One account: name, email, studio, role and state. The whole row opens the editor (stretched
 * button); the "…" menu has Modifica, Reimposta password and Disattiva | Riattiva. Cards on
 * phones, a table-like row from `lg`.
 */
export function AccountRow({
  account,
  isSelf,
  onEdit,
  onResetPassword,
  onDeactivate,
  onReactivate,
}: AccountRowProps) {
  const { t } = useTranslation('admin')
  const nameId = useId()
  const canReset = account.active && !isSelf
  return (
    <li
      data-testid="account-row"
      data-account-id={account.id}
      className={cn(
        'relative grid items-center gap-x-4 gap-y-1 px-4 py-3.5 transition-colors duration-150',
        'has-[button.row-open:focus-visible]:ring-2 has-[button.row-open:focus-visible]:ring-ring has-[button.row-open:focus-visible]:ring-inset',
        '[@media(hover:hover)]:hover:bg-accent/50',
        ACCOUNT_COLUMNS,
        !account.active && 'bg-muted/50',
      )}
    >
      <div className="min-w-0 pr-10 lg:pr-0">
        <h3 id={nameId} className="truncate text-[1.0625rem] font-semibold">
          <button
            type="button"
            onClick={() => {
              onEdit(account)
            }}
            className="row-open text-left outline-none after:absolute after:inset-0 after:content-['']"
          >
            {account.displayName}
          </button>
        </h3>
        <p className="truncate text-sm text-muted-foreground">{account.email}</p>
      </div>
      <p className="truncate text-[0.9375rem] text-muted-foreground lg:text-foreground">
        {account.studioName}
      </p>
      <p className="text-sm text-muted-foreground lg:text-foreground">
        {t(`role.${account.role}`)}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        {isSelf && <Badge variant="secondary">{t('badges.you')}</Badge>}
        {!account.active && <Badge variant="outline">{t('badges.inactive')}</Badge>}
        {account.active && !account.studioActive && (
          <Badge variant="outline">{t('badges.studioInactive')}</Badge>
        )}
        {account.mustChangePassword && account.temporaryPasswordExpiresAt && (
          <Badge variant="outline" className="border-warning/50 text-warning">
            {t('badges.temporaryPassword')}
            <span className="sr-only">
              {' '}
              {t('badges.temporaryPasswordUntil', {
                date: formatDay(account.temporaryPasswordExpiresAt),
              })}
            </span>
          </Badge>
        )}
      </div>
      <div className="absolute top-2 right-2 lg:static lg:justify-self-end">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="relative z-10 text-muted-foreground"
              aria-label={t('row.actions', { name: account.displayName })}
            >
              <EllipsisVertical aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">
            <DropdownMenuItem
              className="min-h-11"
              onSelect={() => {
                onEdit(account)
              }}
            >
              <Pencil aria-hidden="true" />
              {t('row.edit')}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="min-h-11"
              disabled={!canReset}
              onSelect={() => {
                onResetPassword(account)
              }}
            >
              <KeyRound aria-hidden="true" />
              {t('row.resetPassword')}
            </DropdownMenuItem>
            {account.active ? (
              <DropdownMenuItem
                className="min-h-11 text-destructive focus:text-destructive"
                disabled={isSelf}
                onSelect={() => {
                  onDeactivate(account)
                }}
              >
                <PowerOff aria-hidden="true" />
                {t('row.deactivate')}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                className="min-h-11"
                onSelect={() => {
                  onReactivate(account)
                }}
              >
                <Power aria-hidden="true" />
                {t('row.reactivate')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  )
}
