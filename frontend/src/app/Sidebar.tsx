import { LogOut, Monitor, Moon, Sun } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { Logo, Wordmark } from '@/components/app/Logo'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/cn'
import { PrivacyToggle } from '@/privacy/PrivacyToggle'
import type { Theme } from '@/theme/theme'
import { useTheme } from '@/theme/useTheme'
import { sectionGroups, sectionsForRole } from './sections'

const nextTheme: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' }
const themeIcons = { system: Monitor, light: Sun, dark: Moon } as const

/** Desktop navigation (≥ lg), 248px. */
export function Sidebar() {
  const { t } = useTranslation(['common', 'settings'])
  const { session, logout } = useAuth()
  const { theme, setTheme } = useTheme()
  const [confirmLogout, setConfirmLogout] = useState(false)
  const ThemeIcon = themeIcons[theme]
  const themeLabel = t('theme.toggle', { theme: t(`theme.${theme}`) })
  const displayName = session?.displayName ?? ''

  return (
    <aside
      data-testid="sidebar"
      className="pt-safe pl-safe sticky top-0 hidden h-dvh w-(--sidebar-width) shrink-0 flex-col border-r bg-card lg:flex"
    >
      <div className="flex items-center gap-3 px-5 pt-6 pb-7">
        <Logo size={40} />
        <Wordmark />
      </div>

      <nav aria-label={t('nav.main')} className="flex-1 space-y-6 overflow-y-auto px-3">
        {sectionGroups.map((group) => (
          <div key={group.id}>
            <p className="px-3 pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {t(group.labelKey)}
            </p>
            <ul className="space-y-0.5">
              {sectionsForRole(session?.role)
                .filter((section) => section.group === group.id)
                .map((section) => {
                  const Icon = section.icon
                  return (
                    <li key={section.id}>
                      <NavLink
                        to={section.path}
                        viewTransition
                        className={({ isActive }) =>
                          cn(
                            'flex h-10 items-center gap-3 rounded-lg px-3 text-[0.9375rem] font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            isActive
                              ? 'bg-secondary text-secondary-foreground'
                              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                          )
                        }
                      >
                        <Icon className="size-[1.125rem]" strokeWidth={1.9} aria-hidden="true" />
                        {t(section.labelKey)}
                      </NavLink>
                    </li>
                  )
                })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="pb-safe border-t p-3">
        <PrivacyToggle variant="row" className="mb-1" />
        <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary font-display text-[0.9375rem] font-semibold text-secondary-foreground"
          >
            {displayName.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium" data-testid="sidebar-user">
              {displayName}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {t(`settings:account.role.${session?.role ?? 'user'}`)}
            </span>
          </span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={themeLabel}
                onClick={() => {
                  setTheme(nextTheme[theme])
                }}
              >
                <ThemeIcon aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{themeLabel}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('actions.logout')}
                onClick={() => {
                  setConfirmLogout(true)
                }}
              >
                <LogOut aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t('actions.logout')}</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <ConfirmDialog
        open={confirmLogout}
        onOpenChange={setConfirmLogout}
        title={t('settings:logout.confirmTitle')}
        description={t('settings:logout.confirmBody')}
        confirmLabel={t('settings:logout.confirm')}
        onConfirm={() => {
          void logout()
        }}
      />
    </aside>
  )
}
