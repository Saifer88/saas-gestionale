import {
  activeMobileTabIndex,
  activeSectionIndex,
  mobileTabsFor,
  moreSectionsFor,
  sections,
  sectionsForRole,
} from '../sections'

const ids = (list: readonly { id: string }[]) => list.map((item) => item.id)

describe('navigation sections', () => {
  it('keeps the bottom bar as decided, for both roles and both widths', () => {
    expect(ids(mobileTabsFor(false))).toEqual([
      'overview',
      'agenda',
      'clients',
      'packages',
      'expenses',
      'services',
    ])
    expect(ids(mobileTabsFor(true))).toEqual(['overview', 'agenda', 'clients', 'packages', 'more'])
    // The bar does not depend on the role: "Utenti e studi" is never a tab.
    expect(ids(mobileTabsFor(false))).not.toContain('admin')
    expect(ids(mobileTabsFor(true))).not.toContain('admin')
  })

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

  it('shows the admin entry to admins only', () => {
    expect(ids(sectionsForRole('admin'))).toContain('admin')
    expect(ids(sectionsForRole('user'))).not.toContain('admin')
    expect(ids(sectionsForRole(undefined))).not.toContain('admin')
    expect(ids(sectionsForRole('user'))).toEqual(ids(sections).filter((id) => id !== 'admin'))
  })

  it('lists the rest under the header Menu: Corsi, Utenti e studi, Impostazioni', () => {
    expect(ids(moreSectionsFor(false, 'admin'))).toEqual(['courses', 'admin', 'settings'])
    expect(ids(moreSectionsFor(false, 'user'))).toEqual(['courses', 'settings'])
    expect(ids(moreSectionsFor(true, 'admin'))).toEqual([
      'courses',
      'expenses',
      'services',
      'admin',
      'settings',
    ])
    expect(ids(moreSectionsFor(true, 'user'))).toEqual([
      'courses',
      'expenses',
      'services',
      'settings',
    ])
  })

  it('knows which section owns /utenti', () => {
    expect(sections[activeSectionIndex('/utenti')]?.id).toBe('admin')
    // On the compact bar it keeps the "Altro" tab current.
    const tabs = mobileTabsFor(true)
    expect(tabs[activeMobileTabIndex(tabs, '/utenti')]?.id).toBe('more')
    // On the six-tab bar no tab is current.
    expect(activeMobileTabIndex(mobileTabsFor(false), '/utenti')).toBe(-1)
  })
})
