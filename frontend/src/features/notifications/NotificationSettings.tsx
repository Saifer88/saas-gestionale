import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellOff, BellRing, Send, ShieldCheck, Smartphone, TriangleAlert } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  getNotificationPreferences,
  notificationKeys,
  updateNotificationPreferences,
} from '@/api/notifications'
import { getVapidPublicKey, pushKeys } from '@/api/push'
import type { NotificationPreferences } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { InstallGuidance } from '@/features/pwa/InstallCard'
import { cn } from '@/lib/cn'
import { showTestNotification } from './push'
import {
  notificationTypes,
  TIME_PATTERN,
  type LeadTime,
  type NotificationTypeDefinition,
  type NotificationTypeKey,
} from './types'
import { usePushState, type PushState } from './usePushState'

const MUTATION_KEY = ['notifications', 'preferences', 'update'] as const

const stateIcon: Record<PushState, typeof BellRing> = {
  unsupported: BellOff,
  'needs-install': Smartphone,
  default: BellOff,
  denied: BellOff,
  subscribed: BellRing,
  error: TriangleAlert,
}

/** Master switch for this device: drives the push state machine. */
function DeviceRow() {
  const { t } = useTranslation('settings')
  const { state, checking, busy, enable, disable } = usePushState()
  const switchId = useId()
  const descriptionId = useId()
  const Icon = stateIcon[state]
  const switchable = state === 'default' || state === 'subscribed' || state === 'error'
  const [testing, setTesting] = useState<NotificationTypeKey | null>(null)
  // The server advertises whether test pushes are enabled.
  const vapid = useQuery({
    queryKey: pushKeys.vapidKey,
    queryFn: ({ signal }) => getVapidPublicKey(signal),
    enabled: state === 'subscribed',
    retry: false,
  })
  const testEnabled = state === 'subscribed' && vapid.data?.testEnabled === true
  const sendTest = (type: NotificationTypeKey) => {
    setTesting(type)
    showTestNotification(type)
      .then(() => toast.success(t('notifications.testSent')))
      .catch(() => toast.error(t('notifications.testError')))
      .finally(() => {
        setTesting(null)
      })
  }

  const onToggle = async (checked: boolean) => {
    if (checked) {
      const result = await enable()
      if (result === 'subscribed') toast.success(t('notifications.device.enabled'))
      else if (result === 'error') toast.error(t('notifications.device.enableError'))
    } else {
      const result = await disable()
      if (result === 'default') toast(t('notifications.device.disabled'))
      else toast.error(t('notifications.device.disableError'))
    }
  }

  return (
    <div data-testid="push-device" data-state={checking ? 'checking' : state}>
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={cn(
            'grid size-10 shrink-0 place-items-center rounded-xl transition-colors duration-150',
            state === 'subscribed'
              ? 'bg-primary text-primary-foreground'
              : 'bg-secondary text-secondary-foreground',
          )}
        >
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          {switchable ? (
            <label htmlFor={switchId} className="block text-[0.9375rem] font-semibold">
              {t('notifications.device.label')}
            </label>
          ) : (
            <p className="text-[0.9375rem] font-semibold">{t('notifications.device.label')}</p>
          )}
          <p
            id={descriptionId}
            aria-live="polite"
            className={cn(
              'mt-0.5 text-sm text-muted-foreground',
              state === 'error' && 'text-destructive',
            )}
          >
            {checking
              ? t('notifications.device.checking')
              : t(`notifications.device.states.${state}`)}
          </p>
        </div>
        {switchable && (
          <Switch
            id={switchId}
            size="lg"
            className="mt-1"
            checked={state === 'subscribed'}
            disabled={checking || busy}
            aria-describedby={descriptionId}
            onCheckedChange={(checked) => void onToggle(checked)}
          />
        )}
      </div>
      {state === 'denied' && (
        <p className="mt-3 rounded-xl bg-muted p-3 text-sm text-muted-foreground">
          {t('notifications.device.deniedHelp')}
        </p>
      )}
      {state === 'needs-install' && (
        <div className="mt-4 rounded-xl bg-muted p-4" data-testid="push-install-guidance">
          <p className="mb-3 text-sm font-semibold">{t('notifications.device.installTitle')}</p>
          <InstallGuidance />
        </div>
      )}
      <div className="mt-4 border-t pt-4">
        <h3 className="text-sm font-semibold">{t('notifications.testTitle')}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {state !== 'subscribed'
            ? t('notifications.testActivate')
            : vapid.isPending
              ? t('notifications.device.checking')
              : vapid.isError
                ? t('notifications.testUnavailable')
                : testEnabled
                  ? t('notifications.testHint')
                  : t('notifications.testDisabled')}
        </p>
        {testEnabled && (
          <div
            role="group"
            aria-label={t('notifications.testTitle')}
            className="mt-3 flex flex-wrap gap-2"
            data-testid="push-test"
          >
            {notificationTypes.map(({ key }) => (
              <Button
                key={key}
                type="button"
                variant="outline"
                className="w-full sm:w-auto"
                disabled={testing !== null}
                onClick={() => {
                  sendTest(key)
                }}
              >
                <Send aria-hidden="true" />
                {t(`notifications.types.${key}.test`)}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function TimeOption({
  id,
  value,
  onCommit,
}: {
  id: string
  value: string
  onCommit: (time: string) => void
}) {
  // Local draft: committing on every keystroke would PUT partial edits.
  const [draft, setDraft] = useState(value)
  const [synced, setSynced] = useState(value)
  if (value !== synced) {
    setSynced(value)
    setDraft(value)
  }
  const commit = () => {
    if (TIME_PATTERN.test(draft) && draft !== value) onCommit(draft)
    else setDraft(value)
  }
  return (
    <Input
      id={id}
      type="time"
      step={60}
      value={draft}
      className="w-auto min-w-32 tabular"
      onChange={(event) => {
        setDraft(event.target.value)
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit()
      }}
    />
  )
}

function TypeRow({
  definition,
  preferences,
  onChange,
}: {
  definition: NotificationTypeDefinition
  preferences: NotificationPreferences
  onChange: (patch: Record<string, unknown>) => void
}) {
  const { t } = useTranslation('settings')
  const { key, icon: Icon, option, toggle } = definition
  const current = preferences[key] as { enabled: boolean } & Record<string, unknown>
  const switchId = useId()
  const optionId = useId()
  const descriptionId = useId()
  const toggleId = useId()
  const toggleHintId = useId()

  return (
    <li className="py-4 first:pt-0 last:pb-0" data-testid={`notification-type-${key}`}>
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-link"
        >
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <label htmlFor={switchId} className="block text-[0.9375rem] font-semibold">
            {t(`notifications.types.${key}.title`)}
          </label>
          <p id={descriptionId} className="mt-0.5 text-sm text-muted-foreground">
            {t(`notifications.types.${key}.description`)}
          </p>
        </div>
        <Switch
          id={switchId}
          size="lg"
          className="mt-1"
          checked={current.enabled}
          aria-describedby={descriptionId}
          onCheckedChange={(enabled) => {
            onChange({ enabled })
          }}
        />
      </div>
      {/* Options collapse with the switch; `inert` keeps them out of tab order when hidden. */}
      <div
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-opacity',
          current.enabled ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
        inert={!current.enabled}
      >
        <div className="overflow-hidden">
          <div className="flex min-h-11 items-center justify-between gap-4 pt-3 pl-13">
            <label htmlFor={optionId} className="text-[0.9375rem]">
              {t(`notifications.types.${key}.option`)}
            </label>
            {option.kind === 'leadTime' ? (
              <Select
                value={String(current[option.field])}
                onValueChange={(value) => {
                  onChange({ [option.field]: Number(value) })
                }}
              >
                <SelectTrigger id={optionId} className="min-w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {option.values.map((minutes: LeadTime) => (
                    <SelectItem key={minutes} value={String(minutes)}>
                      {t(`notifications.leadTime.${minutes}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <TimeOption
                id={optionId}
                value={String(current[option.field])}
                onCommit={(time) => {
                  onChange({ [option.field]: time })
                }}
              />
            )}
          </div>
          {toggle && (
            <div className="flex min-h-11 items-start justify-between gap-4 pt-3 pl-13">
              <div className="min-w-0">
                <label htmlFor={toggleId} className="text-[0.9375rem]">
                  {t(`notifications.toggles.${toggle.field}.label`)}
                </label>
                <p id={toggleHintId} className="mt-0.5 text-sm text-muted-foreground">
                  {t(`notifications.toggles.${toggle.field}.hint`)}
                </p>
              </div>
              <Switch
                id={toggleId}
                size="lg"
                className="mt-0.5"
                checked={current[toggle.field] === true}
                aria-describedby={toggleHintId}
                onCheckedChange={(checked) => {
                  onChange({ [toggle.field]: checked })
                }}
              />
            </div>
          )}
        </div>
      </div>
    </li>
  )
}

/** Account-level preferences, one row per registry entry, saved optimistically. */
function TypeList() {
  const { t } = useTranslation(['settings', 'common'])
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: notificationKeys.preferences,
    queryFn: ({ signal }) => getNotificationPreferences(signal),
  })
  const mutation = useMutation({
    mutationKey: MUTATION_KEY,
    mutationFn: updateNotificationPreferences,
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.preferences })
      const previous = queryClient.getQueryData<NotificationPreferences>(
        notificationKeys.preferences,
      )
      queryClient.setQueryData(notificationKeys.preferences, next)
      return { previous }
    },
    onError: (_error, _next, context) => {
      if (context?.previous) {
        queryClient.setQueryData(notificationKeys.preferences, context.previous)
      }
      toast.error(t('notifications.saveError'))
    },
    onSettled: () => {
      // Only the last pending change reconciles with the server.
      if (queryClient.isMutating({ mutationKey: MUTATION_KEY }) <= 1) {
        void queryClient.invalidateQueries({ queryKey: notificationKeys.preferences })
      }
    },
  })

  if (query.isPending) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label={t('common:status.loading')}>
        {notificationTypes.map(({ key }) => (
          <div key={key} className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3.5 w-56 max-w-full" />
            </div>
            <Skeleton className="h-7 w-12 rounded-full" />
          </div>
        ))}
      </div>
    )
  }

  if (query.isError) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3" role="alert">
        <p className="text-sm text-muted-foreground">{t('notifications.loadError')}</p>
        <Button type="button" variant="outline" onClick={() => void query.refetch()}>
          {t('common:actions.retry')}
        </Button>
      </div>
    )
  }

  const update = (key: NotificationTypeDefinition['key'], patch: Record<string, unknown>) => {
    // Build from the latest cache (optimistic state included) so quick taps do not overwrite each other.
    const current =
      queryClient.getQueryData<NotificationPreferences>(notificationKeys.preferences) ?? query.data
    mutation.mutate({ ...current, [key]: { ...current[key], ...patch } })
  }

  return (
    <ul className="divide-y">
      {notificationTypes.map((definition) => (
        <TypeRow
          key={definition.key}
          definition={definition}
          preferences={query.data}
          onChange={(patch) => {
            update(definition.key, patch)
          }}
        />
      ))}
    </ul>
  )
}

/** Settings › Notifiche: device subscription + per-type preferences. */
export function NotificationSettings() {
  const { t } = useTranslation('settings')
  return (
    <div>
      <DeviceRow />
      <div className="mt-5 border-t pt-5">
        <h3 className="mb-4 text-[0.8125rem] font-semibold tracking-wide text-muted-foreground uppercase">
          {t('notifications.typesTitle')}
        </h3>
        <TypeList />
      </div>
      <div className="mt-5 space-y-2 border-t pt-4 text-sm text-muted-foreground">
        <p>{t('notifications.scopeHint')}</p>
        <p className="flex items-start gap-2">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
          {t('notifications.privacy')}
        </p>
      </div>
    </div>
  )
}
