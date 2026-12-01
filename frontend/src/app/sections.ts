import {
  CalendarDays,
  ClipboardList,
  Dumbbell,
  Ellipsis,
  Layers,
  ReceiptText,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react'

export type SectionGroup = 'studio' | 'app'

export type MobileTabId = 'agenda' | 'clients' | 'courses' | 'packages' | 'more'

export interface Section {
  id: 'agenda' | 'clients' | 'courses' | 'packages' | 'expenses' | 'services' | 'settings'
  path: string
  icon: LucideIcon
  labelKey:
    | 'nav.agenda'
    | 'nav.clients'
    | 'nav.courses'
    | 'nav.packages'
    | 'nav.expenses'
    | 'nav.services'
    | 'nav.settings'
  group: SectionGroup
  /** The bottom tab (< lg) that is current while this section is open. */
  mobileTab: MobileTabId
}

/** Order = desktop sidebar order. */
export const sections: readonly Section[] = [
  {
    id: 'agenda',
    path: '/agenda',
    icon: CalendarDays,
    labelKey: 'nav.agenda',
    group: 'studio',
    mobileTab: 'agenda',
  },
  {
    id: 'clients',
    path: '/clienti',
    icon: Users,
    labelKey: 'nav.clients',
    group: 'studio',
    mobileTab: 'clients',
  },
  {
    id: 'courses',
    path: '/corsi',
    icon: Dumbbell,
    labelKey: 'nav.courses',
    group: 'studio',
    mobileTab: 'courses',
  },
  {
    id: 'packages',
    path: '/pacchetti',
    icon: Layers,
    labelKey: 'nav.packages',
    group: 'studio',
    mobileTab: 'packages',
  },
  {
    id: 'expenses',
    path: '/spese',
    icon: ReceiptText,
    labelKey: 'nav.expenses',
    group: 'studio',
    mobileTab: 'more',
  },
  {
    id: 'services',
    path: '/servizi',
    icon: ClipboardList,
    labelKey: 'nav.services',
    group: 'studio',
    mobileTab: 'more',
  },
  {
    id: 'settings',
    path: '/impostazioni',
    icon: Settings,
    labelKey: 'nav.settings',
    group: 'app',
    mobileTab: 'more',
  },
]

export const sectionGroups: readonly {
  id: SectionGroup
  labelKey: 'nav.groups.studio' | 'nav.groups.app'
}[] = [
  { id: 'studio', labelKey: 'nav.groups.studio' },
  { id: 'app', labelKey: 'nav.groups.app' },
]

export const MORE_PATH = '/altro'

export interface MobileTab {
  id: MobileTabId
  path: string
  icon: LucideIcon
  labelKey: Section['labelKey'] | 'nav.more'
}

const sectionTab = (id: Section['id']): MobileTab => {
  const section = sections.find((candidate) => candidate.id === id)
  if (!section) throw new Error(`Unknown section ${id}`)
  return { id: section.mobileTab, path: section.path, icon: section.icon, labelKey: section.labelKey }
}

/** Bottom tab bar (< lg): four sections plus "Altro", which lists the remaining ones. */
export const mobileTabs: readonly MobileTab[] = [
  sectionTab('agenda'),
  sectionTab('clients'),
  sectionTab('courses'),
  sectionTab('packages'),
  { id: 'more', path: MORE_PATH, icon: Ellipsis, labelKey: 'nav.more' },
]

/** Sections reached through "Altro" on mobile. */
export const moreSections: readonly Section[] = sections.filter(
  (section) => section.mobileTab === 'more',
)

export const DEFAULT_PATH = '/clienti'

const owns = (path: string, pathname: string) =>
  pathname === path || pathname.startsWith(`${path}/`)

/** Index of the section owning `pathname` (`/clienti/123` → clients), or -1. */
export function activeSectionIndex(pathname: string): number {
  return sections.findIndex((section) => owns(section.path, pathname))
}

/** Index of the bottom tab owning `pathname` (`/servizi` → Altro), or -1. */
export function activeMobileTabIndex(pathname: string): number {
  if (owns(MORE_PATH, pathname)) return mobileTabs.findIndex((tab) => tab.id === 'more')
  const section = sections[activeSectionIndex(pathname)]
  return section ? mobileTabs.findIndex((tab) => tab.id === section.mobileTab) : -1
}
