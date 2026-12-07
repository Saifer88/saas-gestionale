import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { clientKeys, latestLessonEnds } from '@/api/clients'
import type { ClientSummary, Uuid } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ClientAvatar } from '@/features/clients/ClientAvatar'
import { fullName, matchesClient } from '@/features/clients/domain/search'
import { useAllClients } from '@/features/clients/useClients'
import { cn } from '@/lib/cn'
import { key } from '@/lib/text'

interface ClientComboboxProps {
  /** `id` of the input (for an external `<label htmlFor>`). */
  id?: string
  value: Uuid | null
  onChange: (clientId: Uuid) => void
  /** Accessible name when there is no external label (default "Cliente"). */
  label?: string
  /** Clients never offered (e.g. the other participants of a session). */
  exclude?: readonly Uuid[]
  /** Archived clients still offered (edits keeping an archived client). */
  includeArchived?: readonly Uuid[]
  placeholder?: string
  disabled?: boolean
  invalid?: boolean
  'aria-describedby'?: string
  className?: string
}

const byName = (a: ClientSummary, b: ClientSummary) =>
  key(a.lastName).localeCompare(key(b.lastName), 'it') ||
  key(a.firstName).localeCompare(key(b.firstName), 'it')

/**
 * Client picker: an ARIA 1.2 combobox (input + listbox) over the whole anagrafica with the
 * Swift `ClientSearch` matching (accent-insensitive, every token, phone digits). Active clients
 * only, plus `includeArchived`; `exclude` hides clients. ↑/↓ move, Enter picks, Esc closes.
 * Once picked, the client shows as a chip with "Cambia".
 */
export function ClientCombobox({
  id,
  value,
  onChange,
  label,
  exclude = [],
  includeArchived = [],
  placeholder,
  disabled = false,
  invalid = false,
  'aria-describedby': describedBy,
  className,
}: ClientComboboxProps) {
  const { t } = useTranslation()
  const clients = useAllClients()
  const generatedId = useId()
  const inputId = id ?? `${generatedId}-input`
  const listId = `${generatedId}-list`
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [editing, setEditing] = useState(false)
  const recent = useQuery({
    queryKey: clientKeys.latestLessonEnds,
    queryFn: ({ signal }) => latestLessonEnds(signal),
    enabled: open && !disabled,
    staleTime: 0,
    refetchOnWindowFocus: false,
  })
  const loading = clients.isPending || recent.isFetching

  const selected = useMemo(
    () => (value ? (clients.data ?? []).find((client) => client.id === value) : undefined),
    [clients.data, value],
  )

  const options = useMemo(() => {
    const excluded = new Set(exclude)
    const archivedAllowed = new Set(includeArchived)
    return (clients.data ?? [])
      .filter((client) => !excluded.has(client.id))
      .filter((client) => !client.archived || archivedAllowed.has(client.id))
      .filter((client) => matchesClient(client, query, 'all'))
      .sort((a, b) => {
        const first = recent.data?.[a.id] ?? ''
        const second = recent.data?.[b.id] ?? ''
        return first === second ? byName(a, b) : first > second ? -1 : 1
      })
  }, [clients.data, recent.data, exclude, includeArchived, query])

  const showChip = !!selected && !editing
  const expanded = open && !disabled
  const active =
    expanded && !loading ? options[Math.min(activeIndex, options.length - 1)] : undefined
  const optionId = (clientId: Uuid) => `${generatedId}-option-${clientId}`

  const pick = (client: ClientSummary) => {
    onChange(client.id)
    setQuery('')
    setOpen(false)
    setEditing(false)
  }

  const closeEditing = () => {
    setOpen(false)
    setQuery('')
    if (selected) setEditing(false)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        if (!open) {
          setOpen(true)
          setActiveIndex(0)
        } else {
          setActiveIndex((index) => Math.min(index + 1, Math.max(options.length - 1, 0)))
        }
        break
      case 'ArrowUp':
        event.preventDefault()
        setOpen(true)
        setActiveIndex((index) => Math.max(index - 1, 0))
        break
      case 'Home':
        if (open) {
          event.preventDefault()
          setActiveIndex(0)
        }
        break
      case 'End':
        if (open) {
          event.preventDefault()
          setActiveIndex(Math.max(options.length - 1, 0))
        }
        break
      case 'Enter':
        if (active) {
          event.preventDefault()
          pick(active)
        }
        break
      case 'Escape':
        if (open || editing) {
          // Keep the surrounding sheet open: Esc only closes the list.
          event.preventDefault()
          event.stopPropagation()
          closeEditing()
        }
        break
    }
  }

  if (showChip) {
    const name = fullName(selected)
    return (
      <div
        className={cn(
          'flex min-h-14 items-center gap-3 rounded-xl border bg-card py-2 pr-2 pl-2.5 dark:bg-muted',
          className,
        )}
        data-testid="client-combobox-selected"
      >
        <ClientAvatar
          firstName={selected.firstName}
          lastName={selected.lastName}
          archived={selected.archived}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.9375rem] font-medium">{name}</span>
          {selected.archived && (
            <span className="block text-xs text-muted-foreground">
              {t('clientPicker.archived')}
            </span>
          )}
        </span>
        {!disabled && (
          <Button
            type="button"
            variant="ghost"
            className="text-link"
            aria-label={t('clientPicker.changeLabel', { name })}
            onClick={() => {
              setEditing(true)
              setOpen(true)
              setActiveIndex(0)
              // The input mounts on the next render.
              requestAnimationFrame(() => inputRef.current?.focus())
            }}
          >
            {t('clientPicker.change')}
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className={cn('relative', className)}>
      <Search
        className="pointer-events-none absolute top-1/2 left-3.5 size-[1.125rem] -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        ref={inputRef}
        id={inputId}
        role="combobox"
        type="text"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        aria-label={id ? undefined : (label ?? t('clientPicker.label'))}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={active ? optionId(active.id) : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        placeholder={placeholder ?? t('clientPicker.placeholder')}
        disabled={disabled}
        value={query}
        className="pl-10"
        onChange={(event) => {
          setQuery(event.target.value)
          setOpen(true)
          setActiveIndex(0)
        }}
        onFocus={() => {
          setOpen(true)
        }}
        onClick={() => {
          setOpen(true)
        }}
        onBlur={() => {
          closeEditing()
        }}
        onKeyDown={onKeyDown}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label={label ?? t('clientPicker.label')}
        hidden={!expanded}
        className="absolute inset-x-0 top-full z-50 mt-1.5 max-h-72 overflow-y-auto overscroll-contain rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg"
      >
        {loading ? (
          <li role="presentation" className="px-3 py-3 text-sm text-muted-foreground">
            {t('clientPicker.loading')}
          </li>
        ) : options.length === 0 ? (
          <li role="presentation" className="px-3 py-3 text-sm text-muted-foreground">
            {t('clientPicker.empty')}
          </li>
        ) : (
          options.map((client) => {
            const isActive = client.id === active?.id
            return (
              <li
                key={client.id}
                id={optionId(client.id)}
                role="option"
                aria-selected={client.id === value}
                data-active={isActive || undefined}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 data-[active]:bg-accent"
                // Keep the focus in the input (no blur before the click).
                onMouseDown={(event) => {
                  event.preventDefault()
                }}
                onMouseMove={() => {
                  if (!isActive) setActiveIndex(options.indexOf(client))
                }}
                onClick={() => {
                  pick(client)
                }}
                // Options never take the focus (aria-activedescendant): the input handles the keys.
                onKeyDown={(event) => {
                  if (event.key === 'Enter') pick(client)
                }}
              >
                <ClientAvatar
                  firstName={client.firstName}
                  lastName={client.lastName}
                  archived={client.archived}
                  className="size-8 rounded-[0.625rem] text-xs"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem]">{fullName(client)}</span>
                  {(client.email || client.phone) && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {client.email || client.phone}
                    </span>
                  )}
                </span>
                {client.archived && (
                  <span className="text-xs text-muted-foreground">
                    {t('clientPicker.archived')}
                  </span>
                )}
              </li>
            )
          })
        )}
      </ul>
      {expanded && !loading && (
        <span className="sr-only" aria-live="polite">
          {t('clientPicker.results', { count: options.length })}
        </span>
      )}
    </div>
  )
}
