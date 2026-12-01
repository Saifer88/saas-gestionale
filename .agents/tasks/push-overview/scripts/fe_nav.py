import json
import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub

sub('src/app/sections.ts', [
    ("  Layers,\n", "  Layers,\n  LayoutGrid,\n"),
    ("  id: 'agenda' | 'clients' | 'courses' | 'packages' | 'expenses' | 'services' | 'settings'",
     "  id:\n    | 'overview'\n    | 'agenda'\n    | 'clients'\n    | 'courses'\n    | 'packages'\n    | 'expenses'\n    | 'services'\n    | 'settings'"),
    ("  labelKey:\n    | 'nav.agenda'", "  labelKey:\n    | 'nav.overview'\n    | 'nav.agenda'"),
    ("""export const sections: readonly Section[] = [
  {
    id: 'agenda',""", """export const sections: readonly Section[] = [
  {
    id: 'overview',
    path: '/panoramica',
    icon: LayoutGrid,
    labelKey: 'nav.overview',
    group: 'studio',
  },
  {
    id: 'agenda',"""),
    ("""/** Below this width the five tabs no longer fit: the bar keeps four and "Altro" takes the rest. */
export const COMPACT_TABS_QUERY = '(max-width: 339.98px)'""",
     """/**
 * Below this width the six tabs no longer fit (each needs ≥ 62 px for the "Panoramica" label):
 * the bar keeps the first four and "Altro" takes the rest. 375 px phones keep six tabs.
 */
export const COMPACT_TABS_QUERY = '(max-width: 371.98px)'"""),
    ("""const TAB_SECTION_IDS: readonly Section['id'][] = [
  'agenda',""", """const TAB_SECTION_IDS: readonly Section['id'][] = [
  'overview',
  'agenda',"""),
    ("/** Tabs kept when the five do not fit (the first four). */", "/** Tabs kept when the six do not fit (the first four). */"),
    (" * Bottom tab bar (< lg). Normally Agenda, Clienti, Pacchetti, Spese, Servizi; when they do not\n * fit (`compact`) the first four plus \"Altro\".",
     " * Bottom tab bar (< lg). Normally Panoramica, Agenda, Clienti, Pacchetti, Spese, Servizi; when\n * they do not fit (`compact`) the first four plus \"Altro\"."),
    ("export const DEFAULT_PATH = '/clienti'", "/** Landing page after login and for `/` (the Swift app opens on the overview too). */\nexport const DEFAULT_PATH = '/panoramica'"),
])

sub('src/app/router.tsx', [
    ("import { PackagesIndex, PackagesLayout } from '@/features/packages/PackagesLayout'\n",
     "import { OverviewPage } from '@/features/overview/OverviewPage'\nimport { PackagesIndex, PackagesLayout } from '@/features/packages/PackagesLayout'\n"),
    ("      { path: 'agenda', element: <AgendaPage /> },", "      { path: 'panoramica', element: <OverviewPage /> },\n      { path: 'agenda', element: <AgendaPage /> },"),
])

sub('src/components/app/MoreNavButton.tsx', [
    (" * Header button (< lg) to the `/altro` page, which lists the sections that are not tabs\n * (Corsi, Impostazioni).",
     " * Header button (< lg) to the `/altro` page, which lists the sections that are not tabs\n * (Corsi, Impostazioni)."),
])

p = 'src/i18n/locales/it/common.json'
d = json.load(open(p))
nav = d['nav']
d['nav'] = {'main': nav['main'], 'overview': 'Panoramica', **{k: v for k, v in nav.items() if k != 'main'}}
json.dump(d, open(p, 'w'), ensure_ascii=False, indent=2)
open(p, 'a').write('\n')
print('ok common')
