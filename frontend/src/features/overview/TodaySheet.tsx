import { Bell, ChevronDown, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TodayBadge } from '@/app/TodayBadge'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '@/components/ui/drawer'
import { useNow } from '@/features/agenda/useNow'
import { AlertSignal } from '@/features/alerts/AlertMarker'
import { useUpcomingAlerts } from '@/features/alerts/useUpcomingAlerts'
import { cn } from '@/lib/cn'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { TodayPage } from './TodayPage'
import { useTodayIssues } from './useTodayIssues'
import './today-sheet.css'
import { hintSeen, TODAY_PARAM, useOpenToday, useTodayPull } from './useTodayPull'

/**
 * Header icon (phones): opens "Oggi". One numeric badge, top right: red with the lessons to fix
 * (today + yesterday), or, when there are none, yellow with the alerts. Alerts next to lessons
 * to fix show as a small yellow dot, so the two counts never stack on the icon.
 */
export function TodayButton() {
  const { t } = useTranslation()
  const sheet = useSearchParamSheet(TODAY_PARAM)
  const open = useOpenToday()
  const now = useNow()
  const { count } = useTodayIssues(now)
  const alerts = useUpcomingAlerts(now).count
  const description = [
    count ? t('nav.todayAttention', { count }) : '',
    alerts ? t('nav.todayAlerts', { count: alerts }) : '',
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <Button
      variant="ghost"
      size="icon"
      data-testid="today-button"
      aria-label={t('nav.today')}
      aria-description={description || undefined}
      aria-haspopup="dialog"
      aria-expanded={sheet.isOpen}
      className="relative size-11 rounded-full text-muted-foreground lg:hidden"
      onClick={open}
    >
      <Bell className="size-6" strokeWidth={1.9} aria-hidden="true" />
      {count ? (
        <>
          <TodayBadge count={count} className="absolute top-1 right-0.5" />
          {!!alerts && (
            <span
              aria-hidden="true"
              data-testid="alert-signal"
              className="absolute right-2 bottom-2 size-2.5 rounded-full bg-yellow-400 ring-2 ring-background"
            />
          )}
        </>
      ) : (
        !!alerts && <AlertSignal count={alerts} className="absolute top-1 -right-0.5" />
      )}
    </Button>
  )
}

/**
 * The pull tab under the header (phones): a one-time hint that "Oggi" comes down from the top.
 * Tap or drag it down; it bounces and disappears for good once the sheet has been opened (the
 * bell and the header pull keep working).
 */
export function TodayPullTab() {
  const { t } = useTranslation()
  const open = useOpenToday()
  const pull = useTodayPull()
  const sheet = useSearchParamSheet(TODAY_PARAM)
  const [seen, setSeen] = useState(hintSeen)
  if (sheet.isOpen && !seen) setSeen(true)
  if (seen) return null
  return (
    <button
      type="button"
      data-testid="today-pull-tab"
      aria-label={t('nav.todayPull')}
      onClick={open}
      {...pull}
      className={cn(
        'today-pull-tab today-pull-tab-bounce absolute top-full left-1/2 z-10 grid h-5 w-12 -translate-x-1/2 touch-none place-items-center rounded-b-xl border border-t-0 bg-background/95 text-muted-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden',
      )}
    >
      <ChevronDown className="size-4" aria-hidden="true" />
    </button>
  )
}

/**
 * The "Oggi" sheet, mounted once by the shell. Phones: a notification centre sliding down from
 * the top (swipe it up to close); desktop: the regular dialog. Links inside navigate away and
 * close it.
 */
export function TodaySheet() {
  const { t } = useTranslation()
  const sheet = useSearchParamSheet(TODAY_PARAM)
  const isDesktop = useIsDesktop()
  const onOpenChange = (open: boolean) => {
    if (!open) sheet.close()
  }
  if (isDesktop) {
    return (
      <ResponsiveSheet
        open={sheet.isOpen}
        onOpenChange={onOpenChange}
        title={t('nav.today')}
        cancelLabel={t('actions.close')}
      >
        {sheet.isOpen && <TodayPage variant="sheet" />}
      </ResponsiveSheet>
    )
  }
  return (
    <Drawer direction="top" open={sheet.isOpen} onOpenChange={onOpenChange}>
      <DrawerContent
        data-testid="today-sheet"
        className="pt-safe max-h-[88dvh] rounded-b-[1.25rem] shadow-float data-[vaul-drawer-direction=top]:mb-0 data-[vaul-drawer-direction=top]:max-h-[88dvh] data-[vaul-drawer-direction=top]:rounded-b-[1.25rem]"
      >
        <div className="flex items-center justify-between gap-2 px-4 pt-2 pb-1">
          <DrawerTitle className="text-[1.0625rem]">{t('nav.today')}</DrawerTitle>
          <DrawerDescription className="sr-only">{t('nav.todaySwipe')}</DrawerDescription>
          <Button
            variant="ghost"
            size="icon"
            className="-mr-2 rounded-full"
            aria-label={t('actions.close')}
            onClick={() => {
              onOpenChange(false)
            }}
          >
            <X className="size-5" aria-hidden="true" />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3">
          {sheet.isOpen && <TodayPage variant="sheet" />}
        </div>
        {/* Handle at the bottom edge: swipe up to close, like a notification centre. */}
        <div
          aria-hidden="true"
          className="mx-auto mt-1 mb-2.5 h-1.5 w-10 shrink-0 rounded-full bg-input"
        />
      </DrawerContent>
    </Drawer>
  )
}
