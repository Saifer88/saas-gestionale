import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { SettingInfo } from '@/features/settings/SettingInfo'
import {
  useAgendaPreferences,
  useUpdateAgendaPreferences,
} from '@/features/agenda/useAgendaPreferences'
import { alertTypes, type AlertDefinition } from './alerts'
import { WarningTriangle } from './AlertMarker'

function AlertRow({
  definition,
  checked,
  disabled,
  onChange,
}: {
  definition: AlertDefinition
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  const { t } = useTranslation('settings')
  const { key, icon: Icon } = definition
  const switchId = useId()
  const descriptionId = useId()
  return (
    <li className="py-4 first:pt-0 last:pb-0" data-testid={`alert-type-${key}`}>
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="relative grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-link"
        >
          <Icon className="size-5" />
          <WarningTriangle className="absolute -right-1 -bottom-1 size-4" />
        </span>
        <div className="flex min-h-10 min-w-0 flex-1 items-center gap-1.5">
          <label htmlFor={switchId} className="text-[0.9375rem] font-semibold">
            {t(`notifications.alerts.types.${key}.title`)}
          </label>
          <SettingInfo
            id={descriptionId}
            title={t(`notifications.alerts.types.${key}.title`)}
            text={t(`notifications.alerts.types.${key}.description`)}
          />
        </div>
        <Switch
          id={switchId}
          size="lg"
          className="mt-1"
          checked={checked}
          disabled={disabled}
          aria-describedby={descriptionId}
          onCheckedChange={onChange}
        />
      </div>
    </li>
  )
}

/** Settings › Notifiche › Avvisi: which in-app alerts (yellow triangle) to show. */
export function AlertSettings() {
  const { t } = useTranslation(['settings', 'common'])
  const preferences = useAgendaPreferences()
  const update = useUpdateAgendaPreferences()

  if (preferences.isPending) {
    return (
      <div className="flex items-center gap-3" aria-busy="true" aria-label={t('common:status.loading')}>
        <Skeleton className="size-10 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3.5 w-56 max-w-full" />
        </div>
      </div>
    )
  }
  if (preferences.isError) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3" role="alert">
        <p className="text-sm text-muted-foreground">{t('notifications.alerts.loadError')}</p>
        <Button type="button" variant="outline" onClick={() => void preferences.refetch()}>
          {t('common:actions.retry')}
        </Button>
      </div>
    )
  }
  return (
    <>
      <ul className="divide-y">
        {alertTypes.map((definition) => (
          <AlertRow
            key={definition.key}
            definition={definition}
            checked={preferences.data[definition.key]}
            disabled={update.isPending}
            onChange={(checked) => {
              update.mutate(
                { [definition.key]: checked },
                { onError: () => toast.error(t('notifications.saveError')) },
              )
            }}
          />
        ))}
      </ul>
    </>
  )
}
