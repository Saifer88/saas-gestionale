import { Menu, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { activeSectionIndex, sections as allSections, sectionsForRole, type Section } from '@/app/sections'
import { useAuth } from '@/auth/useAuth'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import { cn } from '@/lib/cn'
import { useIsDesktop } from '@/lib/useMediaQuery'

export function MoreNavButton() {
  return useIsDesktop() ? null : <MobileMenu />
}

function MobileMenu() {
  const { t } = useTranslation()
  const { session } = useAuth()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const active = allSections[activeSectionIndex(pathname)]?.id
  const sections = sectionsForRole(session?.role)
  const item = (section: Section) => {
    const Icon = section.icon
    return (
      <li key={section.id}>
        <Link
          to={section.path}
          aria-current={section.id === active ? 'page' : undefined}
          className={cn(
            'flex min-h-12 items-center gap-3 rounded-xl px-3 text-[1.0625rem] font-medium transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
            section.id === active && 'bg-secondary text-secondary-foreground',
          )}
          onClick={() => {
            setOpen(false)
          }}
        >
          <Icon className="size-5 shrink-0" aria-hidden="true" />
          {t(section.labelKey)}
        </Link>
      </li>
    )
  }

  return (
    <Drawer direction="right" open={open} onOpenChange={setOpen}>
      <DrawerTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('nav.menu')}
          data-testid="more-nav-button"
          className="size-11 rounded-full text-muted-foreground"
        >
          <Menu className="size-6" strokeWidth={1.9} aria-hidden="true" />
        </Button>
      </DrawerTrigger>
      <DrawerContent className="pt-safe pb-safe">
        <DrawerHeader className="flex-row items-center justify-between border-b">
          <DrawerTitle>{t('nav.menu')}</DrawerTitle>
          <DrawerDescription className="sr-only">{t('more.subtitle')}</DrawerDescription>
          <DrawerClose asChild>
            <Button variant="ghost" size="icon" aria-label={t('actions.close')}>
              <X aria-hidden="true" />
            </Button>
          </DrawerClose>
        </DrawerHeader>
        <nav
          aria-label={t('nav.main')}
          data-testid="mobile-navigation"
          className="flex min-h-0 flex-1 flex-col"
        >
          <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-3">
            {sections.filter((section) => section.group !== 'settings').map(item)}
          </ul>
          {/* Impostazioni is anchored to the bottom, apart from the sections. */}
          <ul className="border-t p-3">
            {sections.filter((section) => section.group === 'settings').map(item)}
          </ul>
        </nav>
      </DrawerContent>
    </Drawer>
  )
}
