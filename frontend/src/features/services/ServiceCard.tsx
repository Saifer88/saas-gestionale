import { Archive, ArchiveRestore, ChevronRight, Pencil } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { TrainingService } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { cn } from '@/lib/cn'
import { activeRates } from './domain/draft'

interface ServiceCardProps {
  service: TrainingService
  onOpen: (service: TrainingService) => void
  onArchive: (service: TrainingService) => void
  onRestore: (service: TrainingService) => void
}

/**
 * One service of the list (Swift `ServicesView` row): name, "N minuti · tariffe per persona",
 * every active rate with its price (and its duration when it differs from the service's),
 * "Archiviato" badge. The whole card opens the editor (stretched button); right click / long
 * press opens Modifica and Archivia | Ripristina.
 */
export function ServiceCard({ service, onOpen, onArchive, onRestore }: ServiceCardProps) {
  const { t } = useTranslation(['services', 'common'])
  const titleId = useId()
  const rates = activeRates(service)

  if (service.importedPackagesOnly) {
    return (
      <li
        data-testid="service-card"
        data-service-id={service.id}
        className="rounded-2xl border bg-card p-4 shadow-card"
      >
        <h2 className="text-[1.0625rem] font-semibold">{service.name}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('list.importedPackagesOnly')}</p>
      </li>
    )
  }

  return (
    <li data-testid="service-card" data-service-id={service.id}>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <article
            aria-labelledby={titleId}
            className={cn(
              'relative flex h-full flex-col rounded-2xl border bg-card p-4 shadow-card select-none',
              'transition-[transform,background-color,border-color] duration-150 ease-out',
              'has-[button:active]:scale-[0.985] has-[button:active]:bg-accent/60 motion-reduce:has-[button:active]:scale-100',
              'has-[button:focus-visible]:ring-2 has-[button:focus-visible]:ring-ring',
              '[@media(hover:hover)]:hover:border-decoration/70',
              service.archived && 'bg-muted/60',
            )}
          >
            <div className="flex items-start gap-3">
              <h2
                id={titleId}
                className="min-w-0 flex-1 text-[1.0625rem] leading-snug font-semibold"
              >
                <button
                  type="button"
                  onClick={() => {
                    onOpen(service)
                  }}
                  className="text-left outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']"
                >
                  {service.name}
                </button>
              </h2>
              <ChevronRight
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </div>
            <p className="tabular mt-0.5 text-sm text-muted-foreground">
              {t('list.summary', { n: service.durationMinutes })}
            </p>
            {rates.length > 0 ? (
              <dl
                aria-label={t('list.ratesLabel', { name: service.name })}
                className="mt-3 space-y-1.5 border-t pt-3"
              >
                {rates.map((rate) => (
                  <div
                    key={rate.id}
                    className="flex items-baseline justify-between gap-3 text-[0.9375rem]"
                  >
                    <dt className="min-w-0 truncate">
                      {rate.name}
                      {rate.durationMinutes !== service.durationMinutes && (
                        <span className="tabular text-muted-foreground">
                          {` · ${t('list.rateDuration', { n: rate.durationMinutes })}`}
                        </span>
                      )}
                    </dt>
                    <dd className="shrink-0">
                      <MoneyText cents={rate.priceCents} className="font-medium" />
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-3 border-t pt-3 text-[0.9375rem] text-muted-foreground">
                {t('list.noRates')}
              </p>
            )}
            {service.archived && (
              <p className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">
                <Archive className="size-3.5" aria-hidden="true" />
                {t('list.archived')}
              </p>
            )}
          </article>
        </ContextMenuTrigger>
        <ContextMenuContent aria-label={t('list.actions', { name: service.name })}>
          <ContextMenuItem
            onSelect={() => {
              onOpen(service)
            }}
          >
            <Pencil aria-hidden="true" />
            {t('common:actions.edit')}
          </ContextMenuItem>
          {service.archived ? (
            <ContextMenuItem
              onSelect={() => {
                onRestore(service)
              }}
            >
              <ArchiveRestore aria-hidden="true" />
              {t('archive.restoreAction')}
            </ContextMenuItem>
          ) : (
            <ContextMenuItem
              onSelect={() => {
                onArchive(service)
              }}
            >
              <Archive aria-hidden="true" />
              {t('archive.action')}
            </ContextMenuItem>
          )}
        </ContextMenuContent>
      </ContextMenu>
    </li>
  )
}
