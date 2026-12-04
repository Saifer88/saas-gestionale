import type { AccountRole } from '@/api/types'
import {
  CalendarDays,
  ClipboardList,
  Dumbbell,
  Ellipsis,
  Layers,
  LayoutGrid,
  ReceiptText,
  Settings,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react'

export type SectionGroup = 'studio' | 'app'

export interface Section {
  id:
    | 'overview'
    | 'agenda'
    | 'clients'
    | 'courses'
    | 'packages'
    | 'expenses'
    | 'services'
    | 'admin'
    | 'settings'
  path: string
  icon: LucideIcon
  labelKey:
    | 'nav.overview'
    | 'nav.agenda'
    | 'nav.clients'
    | 'nav.courses'
    | 'nav.packages'
    | 'nav.expenses'
    | 'nav.services'
    | 'nav.admin'
    | 'nav.settings'
  group: SectionGroup
  /** Visible and reachable only for `admin` accounts (the backend enforces it too). */
  adminOnly?: boolean
}

/** Order = desktop sidebar order. */
export const sections: readonly Section[] = [
  {
    id: 'overview',
    path: '/panoramica',
    icon: LayoutGrid,
    labelKey: 'nav.overview',
    group: 'studio',
  },
  {
    id: 'agenda',
    path: '/agenda',
    icon: CalendarDays,
    labelKey: 'nav.agenda',
    group: 'studio',
  },
  {
    id: 'clients',
    path: '/clienti',
    icon: Users,
    labelKey: 'nav.clients',
    group: 'studio',
  },
  {
    id: 'courses',
    path: '/corsi',
    icon: Dumbbell,
    labelKey: 'nav.courses',
    group: 'studio',
  },
  {
    id: 'packages',
    path: '/pacchetti',
    icon: Layers,
    labelKey: 'nav.packages',
    group: 'studio',
  },
  {
    id: 'expenses',
    path: '/spese',
    icon: ReceiptText,
    labelKey: 'nav.expenses',
    group: 'studio',
  },
  {
    id: 'services',
    path: '/servizi',
    icon: ClipboardList,
    labelKey: 'nav.services',
    group: 'studio',
  },
  {
    id: 'admin',
    path: '/utenti',
    icon: ShieldCheck,
    labelKey: 'nav.admin',
    group: 'app',
    adminOnly: true,
  },
  {
    id: 'settings',
    path: '/impostazioni',
    icon: Settings,
    labelKey: 'nav.settings',
    group: 'app',
  },
]

/** The sections an account can see: `adminOnly` ones are hidden from `user` accounts. */
export function sectionsForRole(role: AccountRole | undefined): readonly Section[] {
  return sections.filter((section) => !section.adminOnly || role === 'admin')
}

export const sectionGroups: readonly {
  id: SectionGroup
  labelKey: 'nav.groups.studio' | 'nav.groups.app'
}[] = [
  { id: 'studio', labelKey: 'nav.groups.studio' },
  { id: 'app', labelKey: 'nav.groups.app' },
]

export const MORE_PATH = '/altro'
export const COMPACT_TABS_QUERY = '(max-width: 399.98px)'
export interface MobileTab {
  id: Section['id'] | 'more'
  path: string
  icon: LucideIcon
  labelKey: Section['labelKey'] | 'nav.more'
}
const TAB_SECTION_IDS: readonly Section['id'][] = [
  'overview',
  'agenda',
  'clients',
  'packages',
  'expenses',
  'services',
]
export function mobileTabsFor(compact: boolean): readonly MobileTab[] {
  const ids = compact ? TAB_SECTION_IDS.slice(0, 4) : TAB_SECTION_IDS
  const tabs: MobileTab[] = ids.map((id) => {
    const section = sections.find((candidate) => candidate.id === id)
    if (!section) throw new Error(`Unknown section ${id}`)
    return { id: section.id, path: section.path, icon: section.icon, labelKey: section.labelKey }
  })
  return compact
    ? [...tabs, { id: 'more', path: MORE_PATH, icon: Ellipsis, labelKey: 'nav.more' }]
    : tabs
}
/** Landing page after login and for `/` (the Swift app opens on the overview too). */
export const DEFAULT_PATH = '/panoramica'

const owns = (path: string, pathname: string) =>
  pathname === path || pathname.startsWith(`${path}/`)

/** Index of the section owning `pathname` (`/clienti/123` → clients), or -1. */
export function activeSectionIndex(pathname: string): number {
  return sections.findIndex((section) => owns(section.path, pathname))
}

export function activeMobileTabIndex(tabs: readonly MobileTab[], pathname: string): number {
  const section = sections[activeSectionIndex(pathname)]
  const owner = tabs.findIndex((tab) => tab.id === section?.id)
  return owner >= 0 ? owner : tabs.findIndex((tab) => tab.id === 'more')
}
