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

export type MobileTabId = Section['id'] | 'more'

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
}

/** Order = desktop sidebar order. */
export const sections: readonly Section[] = [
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
    id: 'settings',
    path: '/impostazioni',
    icon: Settings,
    labelKey: 'nav.settings',
    group: 'app',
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
/** Below this width the five tabs no longer fit: the bar keeps four and "Altro" takes the rest. */
export const COMPACT_TABS_QUERY = '(max-width: 339.98px)'
export interface MobileTab {
  id: MobileTabId
  path: string
  icon: LucideIcon
  labelKey: Section['labelKey'] | 'nav.more'
}
/** Bottom bar order (< lg): the sections shown as tabs, in this order. */
const TAB_SECTION_IDS: readonly Section['id'][] = [
  'agenda',
  'clients',
  'packages',
  'expenses',
  'services',
]
/** Tabs kept when the five do not fit (the first four). */
const COMPACT_TAB_COUNT = 4
const MORE_TAB: MobileTab = { id: 'more', path: MORE_PATH, icon: Ellipsis, labelKey: 'nav.more' }
const sectionTab = (id: Section['id']): MobileTab => {
  const section = sections.find((candidate) => candidate.id === id)
  if (!section) throw new Error(`Unknown section ${id}`)
  return { id: section.id, path: section.path, icon: section.icon, labelKey: section.labelKey }
}
/**
 * Bottom tab bar (< lg). Normally Agenda, Clienti, Pacchetti, Spese, Servizi; when they do not
 * fit (`compact`) the first four plus "Altro". The other sections are reached through
 * {@link moreSectionsFor}.
 */
export function mobileTabsFor(compact: boolean): readonly MobileTab[] {
  const ids = compact ? TAB_SECTION_IDS.slice(0, COMPACT_TAB_COUNT) : TAB_SECTION_IDS
  const tabs = ids.map(sectionTab)
  return compact ? [...tabs, MORE_TAB] : tabs
}
/** Sections listed by the `/altro` page: every one that is not a tab of the current bar. */
export function moreSectionsFor(compact: boolean): readonly Section[] {
  const inBar = new Set(mobileTabsFor(compact).map((tab) => tab.id))
  return sections.filter((section) => !inBar.has(section.id))
}
export const DEFAULT_PATH = '/clienti'

const owns = (path: string, pathname: string) =>
  pathname === path || pathname.startsWith(`${path}/`)

/** Index of the section owning `pathname` (`/clienti/123` → clients), or -1. */
export function activeSectionIndex(pathname: string): number {
  return sections.findIndex((section) => owns(section.path, pathname))
}

/** Index in `tabs` of the tab owning `pathname`, or -1 (e.g. `/corsi`, `/altro` without "Altro"). */
export function activeMobileTabIndex(tabs: readonly MobileTab[], pathname: string): number {
  const section = sections[activeSectionIndex(pathname)]
  const owner = tabs.findIndex((tab) => tab.id === section?.id)
  if (owner >= 0) return owner
  // A section listed under "Altro" keeps that tab current (compact bar only).
  return tabs.findIndex((tab) => tab.id === 'more')
}
