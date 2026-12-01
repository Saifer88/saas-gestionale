import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SessionStatus } from '@/api/types'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/features/clients/form'
import { cn } from '@/lib/cn'
import { AGENDA_PERIODS, type AgendaPeriod } from './domain/period'
import { AGENDA_FILTER_STATUSES, sessionStatusLabel } from './domain/status'

export function PeriodSwitch({
  period,
  onChange,
  className,
}: {
  period: AgendaPeriod
  onChange: (period: AgendaPeriod) => void
  className?: string
}) {
  const { t } = useTranslation('agenda')
  return (
    <SegmentedControl
      value={period}
      onValueChange={onChange}
      aria-label={t('periods.label')}
      options={AGENDA_PERIODS.map((value) => ({ value, label: t(`periods.${value}`) }))}
      className={className}
    />
  )
}

/** ‹ title › and "Oggi" (Swift "Periodo precedente" / "Periodo successivo" / "Oggi"). */
export function PeriodNavigator({
  title,
  onShift,
  onToday,
  isCurrent,
  className,
}: {
  title: string
  onShift: (direction: -1 | 1) => void
  onToday?: () => void
  /** The visible period contains today ("Oggi" disabled). */
  isCurrent?: boolean
  className?: string
}) {
  const { t } = useTranslation('agenda')
  return (
    <div className={cn('flex min-w-0 items-center gap-1', className)}>
      <Button
        variant="ghost"
        size="icon"
        className="shrink-0 text-link"
        aria-label={t('nav.previous')}
        onClick={() => {
          onShift(-1)
        }}
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
      </Button>
      <p
        aria-live="polite"
        data-testid="period-title"
        className="min-w-0 truncate text-center text-[1.0625rem] font-semibold lg:min-w-48"
      >
        {title}
      </p>
      <Button
        variant="ghost"
        size="icon"
        className="shrink-0 text-link"
        aria-label={t('nav.next')}
        onClick={() => {
          onShift(1)
        }}
      >
        <ChevronRight className="size-5" aria-hidden="true" />
      </Button>
      {onToday && (
        <Button variant="outline" size="sm" className="ml-1" disabled={isCurrent} onClick={onToday}>
          {t('today')}
        </Button>
      )}
    </div>
  )
}

interface AgendaFiltersProps {
  status: SessionStatus | null
  query: string
  onStatusChange: (status: SessionStatus | null) => void
  onQueryChange: (query: string) => void
  /** Mobile: the search field hides behind a search icon until used. */
  collapsible?: boolean
  className?: string
}

/** Swift filters: "Tutti gli stati" + statuses except Annullata; search "Cliente o servizio". */
export function AgendaFilters({
  status,
  query,
  onStatusChange,
  onQueryChange,
  collapsible = false,
  className,
}: AgendaFiltersProps) {
  const { t } = useTranslation('agenda')
  const id = useId()
  const searchRef = useRef<HTMLInputElement>(null)
  const [searchOpen, setSearchOpen] = useState(query !== '')
  const showSearch = !collapsible || searchOpen || query !== ''
  return (
    <div className={cn('flex min-w-0 items-center gap-2', className)}>
      <label htmlFor={`${id}-status`} className="sr-only">
        {t('filters.status')}
      </label>
      <NativeSelect
        id={`${id}-status`}
        value={status ?? ''}
        onChange={(event) => {
          const value = event.target.value
          onStatusChange(value ? (value as SessionStatus) : null)
        }}
        className={cn('h-10 text-[0.9375rem]', showSearch && collapsible ? 'w-36' : 'w-44')}
      >
        <option value="">{t('filters.allStatuses')}</option>
        {AGENDA_FILTER_STATUSES.map((value) => (
          <option key={value} value={value}>
            {sessionStatusLabel(value)}
          </option>
        ))}
      </NativeSelect>
      {showSearch ? (
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            ref={searchRef}
            type="search"
            aria-label={t('filters.search')}
            placeholder={t('filters.search')}
            value={query}
            onChange={(event) => {
              onQueryChange(event.target.value)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                event.preventDefault()
                onQueryChange('')
              }
            }}
            className="h-10 pr-10 pl-9 text-[0.9375rem] [&::-webkit-search-cancel-button]:hidden"
          />
          {(query || collapsible) && (
            <button
              type="button"
              aria-label={t('filters.clearSearch')}
              onClick={() => {
                onQueryChange('')
                if (collapsible) setSearchOpen(false)
                else searchRef.current?.focus()
              }}
              className="absolute top-1/2 right-0.5 grid size-10 -translate-y-1/2 place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      ) : (
        <Button
          variant="ghost"
          size="icon"
          className="text-link"
          aria-label={t('filters.openSearch')}
          onClick={() => {
            setSearchOpen(true)
            // Focus once the field is rendered.
            requestAnimationFrame(() => searchRef.current?.focus())
          }}
        >
          <Search className="size-5" aria-hidden="true" />
        </Button>
      )}
    </div>
  )
}
