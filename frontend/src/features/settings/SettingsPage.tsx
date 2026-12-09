import { LogOut, Monitor, Moon, Sun } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { apiMocksEnabled } from '@/auth/demo'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { PageHeader } from '@/components/app/PageHeader'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useAgendaPreferences, useUpdateAgendaPreferences } from '@/features/agenda/useAgendaPreferences'
import { NotificationSettings } from '@/features/notifications/NotificationSettings'
import { InstallCard } from '@/features/pwa/InstallCard'
import { LanguageSelect } from '@/i18n/LanguageSelect'
import { buildInfo } from '@/lib/buildInfo'
import { usePrivacy } from '@/privacy/usePrivacy'
import type { Theme } from '@/theme/theme'
import { useTheme } from '@/theme/useTheme'
import { ChangePasswordForm } from './ChangePasswordForm'

function SettingsSection({
  title,
  children,
  className,
}: {
  title: string
  children: ReactNode
  className?: string
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className={className}>
      <h2
        id={id}
        className="mb-2 px-1 text-[0.8125rem] font-semibold tracking-wide text-muted-foreground uppercase"
      >
        {title}
      </h2>
      <div className="rounded-2xl border bg-card p-4 shadow-card sm:p-5">{children}</div>
    </section>
  )
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-1.5">
      <dt className="text-[0.9375rem]">{label}</dt>
      <dd className="text-right text-[0.9375rem] text-muted-foreground">{value}</dd>
    </div>
  )
}

function AgendaSettings() {
  const { t } = useTranslation(['settings', 'common'])
  const preferences = useAgendaPreferences()
  const update = useUpdateAgendaPreferences()
  const id = useId()
  const remindersId = useId()
  if (preferences.isPending) return <p role="status">{t('common:status.loading')}</p>
  if (preferences.isError) {
    return (
      <div role="alert">
        <p>{t('agenda.loadError')}</p>
        <Button variant="outline" onClick={() => void preferences.refetch()}>{t('common:actions.retry')}</Button>
      </div>
    )
  }
  const onError = () => toast.error(t('agenda.saveError'))
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <label htmlFor={id} className="text-[0.9375rem] font-medium">{t('agenda.showWeekends')}</label>
          <p className="mt-1 text-sm text-muted-foreground">{t('agenda.weekendsHint')}</p>
        </div>
        <Switch
          id={id}
          size="lg"
          checked={preferences.data.showWeekends}
          disabled={update.isPending}
          onCheckedChange={(checked) => update.mutate({ showWeekends: checked }, { onError })}
        />
      </div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <label htmlFor={remindersId} className="text-[0.9375rem] font-medium">
            {t('agenda.whatsappReminders')}
          </label>
          <p className="mt-1 text-sm text-muted-foreground">{t('agenda.whatsappRemindersHint')}</p>
        </div>
        <Switch
          id={remindersId}
          size="lg"
          checked={preferences.data.whatsappReminders}
          disabled={update.isPending}
          onCheckedChange={(checked) => update.mutate({ whatsappReminders: checked }, { onError })}
        />
      </div>
    </div>
  )
}

/** Impostazioni: Notifiche, Aspetto, Lingua, App (install), Account (password, logout), Informazioni. */
export function SettingsPage() {
  const { t } = useTranslation(['settings', 'common'])
  const { theme, setTheme } = useTheme()
  const { session, logout } = useAuth()
  const [confirmLogout, setConfirmLogout] = useState(false)
  const ids = {
    theme: useId(),
    themeHint: useId(),
    language: useId(),
    languageHint: useId(),
    privacy: useId(),
    privacyHint: useId(),
  }
  const { hidden, setHidden } = usePrivacy()

  const themeOptions = [
    { value: 'system', label: t('common:theme.system'), icon: Monitor },
    { value: 'light', label: t('common:theme.light'), icon: Sun },
    { value: 'dark', label: t('common:theme.dark'), icon: Moon },
  ] as const satisfies readonly { value: Theme; label: string; icon: typeof Sun }[]

  const displayName = session?.displayName ?? ''

  return (
    <>
      <PageHeader title={t('title')} />
      {/* Mobile: one column in reading order (wrappers are display:contents); lg: two columns. */}
      <div className="mx-auto flex max-w-[1200px] flex-col gap-8 px-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8 lg:px-8">
        <div className="contents lg:block lg:space-y-8">
          <SettingsSection title={t('notifications.title')} className="order-1 lg:order-none">
            <NotificationSettings />
          </SettingsSection>

          <SettingsSection title={t('install.sectionTitle')} className="order-4 lg:order-none">
            <InstallCard />
          </SettingsSection>

        </div>

        <div className="contents lg:block lg:space-y-8">
          <SettingsSection title={t('appearance.title')} className="order-2 lg:order-none">
            <p id={ids.theme} className="mb-3 text-[0.9375rem] font-medium">
              {t('appearance.theme')}
            </p>
            <SegmentedControl
              value={theme}
              onValueChange={setTheme}
              options={themeOptions}
              aria-labelledby={ids.theme}
              aria-describedby={ids.themeHint}
            />
            <p id={ids.themeHint} className="mt-3 text-sm text-muted-foreground">
              {t('appearance.themeHint')}
            </p>
          </SettingsSection>

          <SettingsSection title={t('privacy.title')} className="order-2 lg:order-none">
            <div className="flex items-center justify-between gap-4">
              <label htmlFor={ids.privacy} className="text-[0.9375rem] font-medium">
                {t('privacy.label')}
              </label>
              <Switch
                id={ids.privacy}
                size="lg"
                checked={hidden}
                aria-describedby={ids.privacyHint}
                onCheckedChange={setHidden}
              />
            </div>
            <p id={ids.privacyHint} className="mt-3 text-sm text-muted-foreground">
              {t('privacy.hint')}
            </p>
          </SettingsSection>
          <SettingsSection title={t('agenda.title')} className="order-2 lg:order-none">
            <AgendaSettings />
          </SettingsSection>
          <SettingsSection title={t('language.title')} className="order-3 lg:order-none">
            <label htmlFor={ids.language} className="mb-3 block text-[0.9375rem] font-medium">
              {t('language.label')}
            </label>
            <LanguageSelect id={ids.language} aria-describedby={ids.languageHint} />
            <p id={ids.languageHint} className="mt-3 text-sm text-muted-foreground">
              {t('language.hint')}
            </p>
          </SettingsSection>

          <SettingsSection title={t('account.title')} className="order-5 lg:order-none">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary font-display text-lg font-semibold text-secondary-foreground"
              >
                {displayName.slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">{t('account.signedInAs')}</p>
                <p
                  className="truncate text-[1.0625rem] font-semibold"
                  data-testid="settings-display-name"
                >
                  {displayName}
                </p>
                <p className="text-sm text-muted-foreground">
                  {t(`account.role.${session?.role ?? 'user'}`)}
                </p>
              </div>
              <SettingsSection title={t('about.title')} className="order-8 lg:order-none lg:col-span-2">
                <dl className="divide-y">
                  <Row
                    label={t('about.version')}
                    value={
                      <span className="tabular">
                        {buildInfo.kind === 'release'
                          ? buildInfo.version
                          : buildInfo.kind === 'dev'
                            ? t('about.devVersion', { commit: buildInfo.commit })
                            : t('about.packageVersion', { version: __APP_VERSION__ })}
                      </span>
                    }
                  />
                  <Row
                    label={t('about.mode')}
                    value={apiMocksEnabled ? t('about.modeMock') : t('about.modeLive')}
                  />
                </dl>
              </SettingsSection>
            </div>

            <div className="mt-5 border-t pt-5">
              <h3 className="mb-4 text-[0.9375rem] font-semibold">{t('password.title')}</h3>
              <ChangePasswordForm />
            </div>
          </SettingsSection>

          <div className="order-7 rounded-2xl border bg-card p-2 shadow-card lg:order-none">
            <Button
              type="button"
              variant="ghost"
              className="w-full justify-start text-destructive hover:bg-destructive/8 hover:text-destructive"
              onClick={() => {
                setConfirmLogout(true)
              }}
            >
              <LogOut aria-hidden="true" />
              {t('logout.label')}
            </Button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmLogout}
        onOpenChange={setConfirmLogout}
        title={t('logout.confirmTitle')}
        description={t('logout.confirmBody')}
        confirmLabel={t('logout.confirm')}
        destructive
        onConfirm={() => {
          void logout()
        }}
      />
    </>
  )
}
