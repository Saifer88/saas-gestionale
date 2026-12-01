import { EllipsisVertical, Pencil, Power, PowerOff } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { AdminStudio } from '@/api/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/cn'

/** Grid of the studios list on `lg`: shared with the column header in the page. */
export const STUDIO_COLUMNS = 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_12rem_2.75rem]'

interface StudioRowProps {
  studio: AdminStudio
  /** The studio of the signed-in admin: cannot be deactivated. */
  isOwn: boolean
  onEdit: (studio: AdminStudio) => void
  onDeactivate: (studio: AdminStudio) => void
  onReactivate: (studio: AdminStudio) => void
}

/** One studio: name, accounts and time zone. The whole row opens the editor. */
export function StudioRow({ studio, isOwn, onEdit, onDeactivate, onReactivate }: StudioRowProps) {
  const { t } = useTranslation('admin')
  const nameId = useId()
  return (
    <li
      data-testid="studio-row"
      data-studio-id={studio.id}
      className={cn(
        'relative grid items-center gap-x-4 gap-y-1 px-4 py-3.5 transition-colors duration-150',
        'has-[button.row-open:focus-visible]:ring-2 has-[button.row-open:focus-visible]:ring-ring has-[button.row-open:focus-visible]:ring-inset',
        '[@media(hover:hover)]:hover:bg-accent/50',
        STUDIO_COLUMNS,
        !studio.active && 'bg-muted/50',
      )}
    >
      <div className="min-w-0 pr-10 lg:pr-0">
        <h3 id={nameId} className="truncate text-[1.0625rem] font-semibold">
          <button
            type="button"
            onClick={() => {
              onEdit(studio)
            }}
            className="row-open text-left outline-none after:absolute after:inset-0 after:content-['']"
          >
            {studio.name}
          </button>
        </h3>
        <p className="truncate text-sm text-muted-foreground lg:hidden">
          {t('row.studioAccounts', {
            count: studio.accountCount,
            active: studio.activeAccountCount,
          })}
        </p>
      </div>
      <p className="hidden truncate text-[0.9375rem] lg:block">
        {t('row.studioAccounts', { count: studio.accountCount, active: studio.activeAccountCount })}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-sm text-muted-foreground">
          {t('row.timeZone', { zone: studio.timeZone })}
        </span>
        {isOwn && <Badge variant="secondary">{t('badges.you')}</Badge>}
        {!studio.active && <Badge variant="outline">{t('badges.inactive')}</Badge>}
      </div>
      <div className="absolute top-2 right-2 lg:static lg:justify-self-end">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="relative z-10 text-muted-foreground"
              aria-label={t('row.actions', { name: studio.name })}
            >
              <EllipsisVertical aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">
            <DropdownMenuItem
              className="min-h-11"
              onSelect={() => {
                onEdit(studio)
              }}
            >
              <Pencil aria-hidden="true" />
              {t('row.edit')}
            </DropdownMenuItem>
            {studio.active ? (
              <DropdownMenuItem
                className="min-h-11 text-destructive focus:text-destructive"
                disabled={isOwn}
                onSelect={() => {
                  onDeactivate(studio)
                }}
              >
                <PowerOff aria-hidden="true" />
                {t('row.deactivate')}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                className="min-h-11"
                onSelect={() => {
                  onReactivate(studio)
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
