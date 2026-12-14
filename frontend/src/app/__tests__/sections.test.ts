import {
  activeMobileTabIndex,
  activeSectionIndex,
  mobileTabs,
  sections,
  sectionsForRole,
} from '../sections'

const ids = (list: readonly { id: string }[]) => list.map((item) => item.id)

describe('navigation sections', () => {
  it('puts "Utenti e studi" before Impostazioni, in the app group, admin only', () => {
    const admin = sections.find((section) => section.id === 'admin')
    expect(admin).toMatchObject({
      path: '/utenti',
      labelKey: 'nav.admin',
      group: 'app',
      adminOnly: true,
    })
    const order = ids(sections)
    expect(order.indexOf('admin')).toBe(order.indexOf('settings') - 1)
  })

  it('keeps Impostazioni apart from the other sections, last', () => {
    expect(sections.at(-1)).toMatchObject({ id: 'settings', group: 'settings' })
    expect(sections.filter((section) => section.group === 'settings')).toHaveLength(1)
  })

  it('shows the admin entry to admins only', () => {
    expect(ids(sectionsForRole('admin'))).toContain('admin')
    expect(ids(sectionsForRole('user'))).not.toContain('admin')
    expect(ids(sectionsForRole(undefined))).not.toContain('admin')
    expect(ids(sectionsForRole('user'))).toEqual(ids(sections).filter((id) => id !== 'admin'))
  })

  it('knows which section owns /utenti', () => {
    expect(sections[activeSectionIndex('/utenti')]?.id).toBe('admin')
  })

  it.each([
    ['/panoramica', 'overview'],
    // "Oggi" is a page opened from the header bell on phones, not a tab: no tab is active.
    ['/panoramica/oggi/', undefined],
    ['/agenda', 'agenda'],
    ['/pacchetti/123', 'packages'],
    ['/spese', 'expenses'],
    ['/clienti/123/appuntamenti', 'clients'],
    ['/corsi/123', undefined],
    ['/servizi', undefined],
    ['/utenti', undefined],
    ['/impostazioni', undefined],
    ['/altro', undefined],
    ['/pacchetti-speciali', undefined],
  ] as const)('marks only the owning mobile destination for %s', (path, expected) => {
    expect(mobileTabs[activeMobileTabIndex(path)]?.id).toBe(expected)
  })
})
