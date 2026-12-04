import { activeSectionIndex, sections, sectionsForRole } from '../sections'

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

  it('shows the admin entry to admins only', () => {
    expect(ids(sectionsForRole('admin'))).toContain('admin')
    expect(ids(sectionsForRole('user'))).not.toContain('admin')
    expect(ids(sectionsForRole(undefined))).not.toContain('admin')
    expect(ids(sectionsForRole('user'))).toEqual(ids(sections).filter((id) => id !== 'admin'))
  })

  it('knows which section owns /utenti', () => {
    expect(sections[activeSectionIndex('/utenti')]?.id).toBe('admin')
  })
})
