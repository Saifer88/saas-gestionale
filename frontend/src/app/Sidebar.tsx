import { LogOut, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Sun } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import { useAuth } from '@/auth/useAuth'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { Logo, Wordmark } from '@/components/app/Logo'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { PrivacyToggle } from '@/privacy/PrivacyToggle'
import type { Theme } from '@/theme/theme'
import { useTheme } from '@/theme/useTheme'
import { sectionGroups, sectionsForRole } from './sections'
import { AlertSignal } from '@/features/alerts/AlertMarker'
import { TodayBadge } from './TodayBadge'

const nextTheme: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' }
const themeIcons = { system: Monitor, light: Sun, dark: Moon } as const

const COLLAPSED_KEY = 'gestionale.sidebar.collapsed'

/** Desktop navigation (≥ lg); the compact rail keeps every destination available. */
export function Sidebar({ issueCount, alertCount }: { issueCount?: number; alertCount?: number }) {
  const { t } = useTranslation(['common', 'settings'])
  const { session, logout } = useAuth()
  const { theme, setTheme } = useTheme()
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === 'true'
    } catch {
      return false
    }
  })
  const toggleLabel = t(collapsed ? 'nav.expand' : 'nav.collapse')
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose
  const ThemeIcon = themeIcons[theme]
  const themeLabel = t('theme.toggle', { theme: t(`theme.${theme}`) })
  const displayName = session?.displayName ?? ''

  return (
    <aside
      data-testid="sidebar"
      className={cn(
        'pt-safe pl-safe sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-card lg:flex',
        collapsed ? 'w-14' : 'w-(--sidebar-width)',
      )}
    >
      <div className={cn('flex items-center gap-3 py-5', collapsed ? 'justify-center' : 'px-4')}>
        {!collapsed && (
          <>
            <Logo size={40} />
            <Wordmark />
          </>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          className={collapsed ? '' : 'ml-auto'}
          aria-expanded={!collapsed}
          aria-controls="desktop-navigation"
          aria-label={toggleLabel}
          title={toggleLabel}
          onClick={() => {
            setCollapsed(!collapsed)
            try {
              localStorage.setItem(COLLAPSED_KEY, String(!collapsed))
            } catch {
              // Storage can be disabled; keep the in-session preference.
            }
          }}
        >
          <ToggleIcon aria-hidden="true" />
        </Button>
      </div>

      <nav
        id="desktop-navigation"
        aria-label={t('nav.main')}
        className={cn('flex flex-1 flex-col gap-6 overflow-y-auto', collapsed ? 'px-1.5' : 'px-3')}
      >
        {[...sectionGroups, { id: 'settings' as const, labelKey: null }]
          .filter((group) => sectionsForRole(session?.role).some((s) => s.group === group.id))
          .map((group) => (
          // Impostazioni is pinned to the bottom, apart from the sections.
          <div key={group.id} className={cn(!group.labelKey && 'mt-auto border-t pt-4')}>
            {group.labelKey && (
              <p
                className={cn(
                  'px-3 pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase',
                  collapsed && 'sr-only',
                )}
              >
                {t(group.labelKey)}
              </p>
            )}
            <ul className="space-y-0.5">
              {sectionsForRole(session?.role)
                .filter((section) => section.group === group.id)
                .map((section) => {
                  const Icon = section.icon
                  return (
                    <li key={section.id}>
                      <NavLink
                        to={section.path}
                        end={section.id === 'overview'}
                        aria-description={
                          section.id === 'today'
                            ? [
                                issueCount ? t('nav.todayAttention', { count: issueCount }) : '',
                                alertCount ? t('nav.todayAlerts', { count: alertCount }) : '',
                              ]
                                .filter(Boolean)
                                .join(', ') || undefined
                            : undefined
                        }
                        title={collapsed ? t(section.labelKey) : undefined}
                        className={({ isActive }) =>
                          cn(
                            'relative flex h-10 items-center gap-3 rounded-lg px-3 text-[0.9375rem] font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            collapsed && 'justify-center px-0',
                            isActive
                              ? 'bg-secondary text-secondary-foreground'
                              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                          )
                        }
                      >
                        <Icon className="size-[1.125rem]" strokeWidth={1.9} aria-hidden="true" />
                        <span className={collapsed ? 'sr-only' : undefined}>
                          {t(section.labelKey)}
                        </span>
                        {section.id === 'today' && !!alertCount && (
                          <AlertSignal
                            count={alertCount}
                            className={collapsed ? 'absolute right-0 bottom-0' : 'ml-auto'}
                          />
                        )}
                        {section.id === 'today' && !!issueCount && (
                          <TodayBadge
                            count={issueCount}
                            className={
                              collapsed ? 'absolute top-0 right-0' : alertCount ? 'ml-1' : 'ml-auto'
                            }
                          />
                        )}
                      </NavLink>
                    </li>
                  )
                })}
            </ul>
          </div>
        ))}
      </nav>

      <div
        className={cn('pb-safe border-t', collapsed ? 'flex flex-col items-center py-2' : 'p-3')}
      >
        <PrivacyToggle variant={collapsed ? 'icon' : 'row'} className="mb-1" />
        <div
          className={cn(
            'flex items-center rounded-xl',
            collapsed ? 'flex-col gap-1' : 'gap-2.5 px-2 py-2',
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'grid size-9 shrink-0 place-items-center rounded-full bg-secondary font-display text-[0.9375rem] font-semibold text-secondary-foreground',
              collapsed && 'hidden',
            )}
          >
            {displayName.slice(0, 1).toUpperCase()}
          </span>
          <span className={collapsed ? 'sr-only' : 'min-w-0 flex-1'}>
            <span className="block truncate text-sm font-medium" data-testid="sidebar-user">
              {displayName}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {t(`settings:account.role.${session?.role ?? 'user'}`)}
            </span>
          </span>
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
