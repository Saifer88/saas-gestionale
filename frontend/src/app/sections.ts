import type { AccountRole } from '@/api/types'
import {
  Calculator,
  CalendarDays,
  ClipboardList,
  Dumbbell,
  Layers,
  LayoutGrid,
  ReceiptText,
  Settings,
  ShieldCheck,
  Sunrise,
  Users,
  type LucideIcon,
} from 'lucide-react'

/** `settings` stands apart, below the labelled groups. */
export type SectionGroup = 'studio' | 'app' | 'settings'

export interface Section {
  id:
    | 'overview'
    | 'today'
    | 'agenda'
    | 'clients'
    | 'courses'
    | 'packages'
    | 'expenses'
    | 'services'
    | 'conversions'
    | 'admin'
    | 'settings'
  path: string
  icon: LucideIcon
  labelKey:
    | 'nav.overview'
    | 'nav.today'
    | 'nav.agenda'
    | 'nav.clients'
    | 'nav.courses'
    | 'nav.packages'
    | 'nav.expenses'
    | 'nav.services'
    | 'nav.conversions'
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
    id: 'today',
    path: '/panoramica/oggi',
    icon: Sunrise,
    labelKey: 'nav.today',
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
    id: 'conversions',
    path: '/conversioni',
    icon: Calculator,
    labelKey: 'nav.conversions',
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
    group: 'settings',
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

function sectionTab(id: Section['id']): Section {
  const section = sections.find((s) => s.id === id)
  if (!section) throw new Error(`Unknown navigation section: ${id}`)
  return section
}

/** "Oggi" is not a tab on phones: the header bell opens its page (`TodayButton`). */
export const mobileTabs: readonly Section[] = [
  sectionTab('overview'),
  sectionTab('clients'),
  sectionTab('agenda'),
  sectionTab('packages'),
  sectionTab('expenses'),
]
/** Landing page after login and for `/` (the Swift app opens on the overview too). */
export const DEFAULT_PATH = '/panoramica'

const owns = (path: string, pathname: string) =>
  pathname === path || pathname.startsWith(`${path}/`)

/** Index of the section owning `pathname` (`/clienti/123` → clients), or -1. */
export function activeSectionIndex(pathname: string): number {
  return owningIndex(sections, pathname)
}

export function activeMobileTabIndex(pathname: string): number {
  // "Oggi" lives under /panoramica but is not a tab: its bell is the active control there.
  if (owns(sectionTab('today').path, pathname)) return -1
  return owningIndex(mobileTabs, pathname)
}

function owningIndex(items: readonly Section[], pathname: string): number {
  return items.reduce(
    (best, tab, index) =>
      owns(tab.path, pathname) && tab.path.length > (items[best]?.path.length ?? 0) ? index : best,
    -1,
  )
}
