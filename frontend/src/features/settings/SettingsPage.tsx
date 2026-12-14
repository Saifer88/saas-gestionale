import {
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  EyeOff,
  Info,
  Languages,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Smartphone,
  Sun,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router'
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
import { cn } from '@/lib/cn'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { usePrivacy } from '@/privacy/usePrivacy'
import type { Theme } from '@/theme/theme'
import { useTheme } from '@/theme/useTheme'
import { ChangePasswordForm } from './ChangePasswordForm'
import { SettingInfo } from './SettingInfo'
import { ExportSettings } from './ExportSettings'

function Card({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border bg-card p-4 shadow-card sm:p-5">{children}</div>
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
  const weekendsHintId = useId()
  const remindersHintId = useId()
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
        <div className="flex min-h-9 items-center gap-1.5">
          <label htmlFor={id} className="text-[0.9375rem] font-medium">{t('agenda.showWeekends')}</label>
          <SettingInfo id={weekendsHintId} title={t('agenda.showWeekends')} text={t('agenda.weekendsHint')} />
        </div>
        <Switch
          id={id}
          size="lg"
          aria-describedby={weekendsHintId}
          checked={preferences.data.showWeekends}
          disabled={update.isPending}
          onCheckedChange={(checked) => update.mutate({ showWeekends: checked }, { onError })}
        />
      </div>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-h-9 items-center gap-1.5">
          <label htmlFor={remindersId} className="text-[0.9375rem] font-medium">
            {t('agenda.whatsappReminders')}
          </label>
          <SettingInfo
            id={remindersHintId}
            title={t('agenda.whatsappReminders')}
            text={t('agenda.whatsappRemindersHint')}
          />
        </div>
        <Switch
          id={remindersId}
          size="lg"
          aria-describedby={remindersHintId}
          checked={preferences.data.whatsappReminders}
          disabled={update.isPending}
          onCheckedChange={(checked) => update.mutate({ whatsappReminders: checked }, { onError })}
        />
      </div>
    </div>
  )
}

function AppearanceSettings() {
  const { t } = useTranslation(['settings', 'common'])
  const { theme, setTheme } = useTheme()
  const id = useId()
  const hintId = useId()
  const themeOptions = [
    { value: 'system', label: t('common:theme.system'), icon: Monitor },
    { value: 'light', label: t('common:theme.light'), icon: Sun },
    { value: 'dark', label: t('common:theme.dark'), icon: Moon },
  ] as const satisfies readonly { value: Theme; label: string; icon: typeof Sun }[]
  return (
    <>
      <div className="mb-3 flex items-center gap-1.5">
        <p id={id} className="text-[0.9375rem] font-medium">
          {t('appearance.theme')}
        </p>
        <SettingInfo id={hintId} title={t('appearance.theme')} text={t('appearance.themeHint')} />
      </div>
      <SegmentedControl
        value={theme}
        onValueChange={setTheme}
        options={themeOptions}
        aria-labelledby={id}
        aria-describedby={hintId}
      />
    </>
  )
}

function PrivacySettings() {
  const { t } = useTranslation('settings')
  const { hidden, setHidden } = usePrivacy()
  const id = useId()
  const hintId = useId()
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-1.5">
          <label htmlFor={id} className="text-[0.9375rem] font-medium">
            {t('privacy.label')}
          </label>
          <SettingInfo id={hintId} title={t('privacy.label')} text={t('privacy.hint')} />
        </div>
        <Switch
          id={id}
          size="lg"
          checked={hidden}
          aria-describedby={hintId}
          onCheckedChange={setHidden}
        />
      </div>
    </>
  )
}

function LanguageSettings() {
  const { t } = useTranslation('settings')
  const id = useId()
  const hintId = useId()
  return (
    <>
      <div className="mb-3 flex items-center gap-1.5">
        <label htmlFor={id} className="text-[0.9375rem] font-medium">
          {t('language.label')}
        </label>
        <SettingInfo id={hintId} title={t('language.label')} text={t('language.hint')} />
      </div>
      <LanguageSelect id={id} aria-describedby={hintId} />
    </>
  )
}

function AccountSettings() {
  const { t } = useTranslation('settings')
  const { session } = useAuth()
  const displayName = session?.displayName ?? ''
  return (
    <>
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary font-display text-lg font-semibold text-secondary-foreground"
        >
          {displayName.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{t('account.signedInAs')}</p>
          <p className="truncate text-[1.0625rem] font-semibold" data-testid="settings-display-name">
            {displayName}
          </p>
          <p className="text-sm text-muted-foreground">
            {t(`account.role.${session?.role ?? 'user'}`)}
          </p>
        </div>
      </div>
      <div className="mt-5 border-t pt-5">
        <h3 className="mb-4 text-[0.9375rem] font-semibold">{t('password.title')}</h3>
        <ChangePasswordForm />
      </div>
    </>
  )
}

function AboutSettings() {
  const { t } = useTranslation('settings')
  return (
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
  )
}

interface SettingsPageDefinition {
  /** URL segment: `/impostazioni/<slug>`. */
  slug: string
  titleKey:
    | 'notifications.title'
    | 'appearance.title'
    | 'privacy.title'
    | 'agenda.title'
    | 'language.title'
    | 'install.sectionTitle'
    | 'export.title'
    | 'account.title'
    | 'about.title'
  icon: LucideIcon
  Content: () => ReactNode
}

/** The settings pages, in menu order. */
const settingsPages: readonly SettingsPageDefinition[] = [
  { slug: 'notifiche', titleKey: 'notifications.title', icon: Bell, Content: NotificationSettings },
  { slug: 'aspetto', titleKey: 'appearance.title', icon: Palette, Content: AppearanceSettings },
  { slug: 'privacy', titleKey: 'privacy.title', icon: EyeOff, Content: PrivacySettings },
  { slug: 'agenda', titleKey: 'agenda.title', icon: CalendarDays, Content: AgendaSettings },
  { slug: 'lingua', titleKey: 'language.title', icon: Languages, Content: LanguageSettings },
  { slug: 'app', titleKey: 'install.sectionTitle', icon: Smartphone, Content: InstallCard },
  { slug: 'esporta', titleKey: 'export.title', icon: Download, Content: ExportSettings },
  { slug: 'account', titleKey: 'account.title', icon: UserRound, Content: AccountSettings },
  { slug: 'informazioni', titleKey: 'about.title', icon: Info, Content: AboutSettings },
]

const SETTINGS_PATH = '/impostazioni'

function LogoutButton() {
  const { t } = useTranslation('settings')
  const { logout } = useAuth()
  const [confirm, setConfirm] = useState(false)
  return (
    <>
      <div className="rounded-2xl border bg-card p-2 shadow-card">
        <Button
          type="button"
          variant="ghost"
          className="w-full justify-start text-destructive hover:bg-destructive/8 hover:text-destructive"
          onClick={() => {
            setConfirm(true)
          }}
        >
          <LogOut aria-hidden="true" />
          {t('logout.label')}
        </Button>
      </div>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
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

/** The list of settings pages (phones: the `/impostazioni` page; desktop: the left pane). */
function SettingsMenu() {
  const { t } = useTranslation('settings')
  return (
    <nav aria-label={t('title')} className="space-y-4">
      <ul className="overflow-hidden rounded-2xl border bg-card shadow-card" data-testid="settings-menu">
        {settingsPages.map(({ slug, titleKey, icon: Icon }) => (
          <li key={slug} className="border-b last:border-b-0">
            <NavLink
              to={`${SETTINGS_PATH}/${slug}`}
              state={{ fromMenu: true }}
              className={({ isActive }) =>
                cn(
                  'pressable flex min-h-14 items-center gap-3.5 px-4 text-[1.0625rem] font-medium transition-colors duration-150 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                  isActive && 'bg-accent',
                )
              }
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
                <Icon className="size-[1.125rem]" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 truncate">{t(titleKey)}</span>
              <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
            </NavLink>
          </li>
        ))}
      </ul>
      <LogoutButton />
    </nav>
  )
}

/**
 * `/impostazioni` layout (same pattern as Pacchetti). ≥ lg: menu | selected page side by side;
 * < lg: the menu and each page are separate screens.
 */
export function SettingsLayout() {
  const { t } = useTranslation('settings')
  const isDesktop = useIsDesktop()
  const { section } = useParams()
  if (isDesktop) {
    return (
      <>
        <PageHeader title={t('title')} />
        <div className="mx-auto grid max-w-[1200px] grid-cols-[300px_minmax(0,1fr)] items-start gap-8 px-8">
          <div className="sticky top-4">
            <SettingsMenu />
          </div>
          <div className="min-w-0">
            <Outlet />
          </div>
        </div>
      </>
    )
  }
  if (section) return <Outlet />
  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mx-auto max-w-[1200px] px-4">
        <SettingsMenu />
      </div>
    </>
  )
}

/** Desktop opens on the first page; phones show the menu (rendered by the layout). */
export function SettingsIndex() {
  const isDesktop = useIsDesktop()
  const first = settingsPages[0]
  return isDesktop && first ? <Navigate to={`${SETTINGS_PATH}/${first.slug}`} replace /> : null
}

/** One settings page: `/impostazioni/:section`. Unknown sections go back to the menu. */
export function SettingsSectionPage() {
  const { t } = useTranslation('settings')
  const isDesktop = useIsDesktop()
  const navigate = useNavigate()
  const location = useLocation()
  const { section } = useParams()
  const page = settingsPages.find((item) => item.slug === section)
  if (!page) return <Navigate to={SETTINGS_PATH} replace />
  const { Content } = page
  const titleId = `settings-${page.slug}`
  if (isDesktop) {
    return (
      <section aria-labelledby={titleId}>
        <h2 id={titleId} className="mb-2 px-1 text-[0.8125rem] font-semibold tracking-wide text-muted-foreground uppercase">
          {t(page.titleKey)}
        </h2>
        <Card>
          <Content />
        </Card>
      </section>
    )
  }
  return (
    <>
      <PageHeader
        title={t(page.titleKey)}
        titleId={titleId}
        leading={
          <Button
            variant="ghost"
            className="-ml-1 gap-0.5 px-2 text-link"
            onClick={() => {
              if ((location.state as { fromMenu?: boolean } | null)?.fromMenu) void navigate(-1)
              else void navigate(SETTINGS_PATH, { replace: true })
            }}
          >
            <ChevronLeft className="size-6" aria-hidden="true" />
            {t('title')}
          </Button>
        }
      />
      <section aria-labelledby={titleId} className="mx-auto max-w-[1200px] px-4">
        <Card>
          <Content />
        </Card>
      </section>
    </>
  )
}
