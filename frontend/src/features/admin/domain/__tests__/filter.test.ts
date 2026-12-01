import type { AdminAccount, AdminStudio } from '@/api/types'
import { filterAccounts, filterStudios } from '../filter'

const account = (overrides: Partial<AdminAccount>): AdminAccount => ({
  id: 'a',
  studioId: 's',
  studioName: 'Studio Paola',
  studioActive: true,
  email: 'a@x.it',
  displayName: 'Anna',
  role: 'user',
  active: true,
  mustChangePassword: false,
  temporaryPasswordExpiresAt: null,
  createdAt: '2025-01-01T00:00:00',
  ...overrides,
})

const studio = (overrides: Partial<AdminStudio>): AdminStudio => ({
  id: 's',
  name: 'Studio Paola',
  timeZone: 'Europe/Rome',
  active: true,
  accountCount: 1,
  activeAccountCount: 1,
  createdAt: '2025-01-01T00:00:00',
  ...overrides,
})

describe('filterAccounts', () => {
  const list = [
    account({ id: '1', displayName: 'Anna Rossi', email: 'anna@studio.it' }),
    account({
      id: '2',
      displayName: 'Luca',
      email: 'luca@palestra.it',
      studioName: 'Palestra Centro',
    }),
    account({ id: '3', displayName: 'Marta', active: false, studioName: 'Palestra Centro' }),
  ]

  it('filters by status', () => {
    expect(filterAccounts(list, '', 'all').map((a) => a.id)).toEqual(['1', '2', '3'])
    expect(filterAccounts(list, '', 'active').map((a) => a.id)).toEqual(['1', '2'])
    expect(filterAccounts(list, '', 'inactive').map((a) => a.id)).toEqual(['3'])
  })

  it('searches name, email and studio, ignoring case and accents', () => {
    expect(filterAccounts(list, 'ANNA', 'all').map((a) => a.id)).toEqual(['1'])
    expect(filterAccounts(list, 'palestra.it', 'all').map((a) => a.id)).toEqual(['2'])
    expect(filterAccounts(list, 'centro', 'all').map((a) => a.id)).toEqual(['2', '3'])
    expect(filterAccounts(list, 'nessuno', 'all')).toEqual([])
  })

  it('combines status and search', () => {
    expect(filterAccounts(list, 'centro', 'active').map((a) => a.id)).toEqual(['2'])
  })
})

describe('filterStudios', () => {
  const list = [
    studio({ id: '1', name: 'Studio Paola' }),
    studio({ id: '2', name: 'Studio Dismesso', active: false }),
  ]

  it('filters by status and name', () => {
    expect(filterStudios(list, '', 'active').map((s) => s.id)).toEqual(['1'])
    expect(filterStudios(list, '', 'inactive').map((s) => s.id)).toEqual(['2'])
    expect(filterStudios(list, 'DISMESSO', 'all').map((s) => s.id)).toEqual(['2'])
  })
})
