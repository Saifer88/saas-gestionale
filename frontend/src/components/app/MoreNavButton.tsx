import { Menu } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { COMPACT_TABS_QUERY, MORE_PATH } from '@/app/sections'
import { useMediaQuery } from '@/lib/useMediaQuery'

/**
 * Header button (< lg) to the `/altro` page, which lists the sections that are not tabs
 * (Corsi, Impostazioni). Uses the hamburger icon (a list of sections) so it is not confused
 * with the ellipsis of the "Altro" tab or of screen overflow menus. Hidden on the compact bar,
 * where "Altro" is already a tab.
 */
export function MoreNavButton() {
  const { t } = useTranslation()
  const compact = useMediaQuery(COMPACT_TABS_QUERY)
  if (compact) return null
  return (
    <Link
      to={MORE_PATH}
      viewTransition
      aria-label={t('nav.menu')}
      data-testid="more-nav-button"
      className="pressable grid size-11 place-items-center rounded-full text-muted-foreground transition-colors duration-150 outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
    >
      <Menu className="size-6" strokeWidth={1.9} aria-hidden="true" />
    </Link>
  )
}
