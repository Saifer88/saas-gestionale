import type { TrainingService } from '@/api/types'
import { byServiceName, matchesService } from '../search'

const service = (name: string, archived = false): TrainingService => ({
  importedPackagesOnly: false,
  id: name,
  name,
  description: '',
  durationMinutes: 60,
  colorHex: '',
  archived,
  rates: [],
})

describe('matchesService (Swift localizedStandardContains)', () => {
  it('hides the import-only service when no usable packages are known', () => {
    expect(
      matchesService({ ...service('Pacchetto importato'), importedPackagesOnly: true }, '', true),
    ).toBe(false)
  })
  it('matches a case- and diacritic-insensitive substring of the name', () => {
    expect(matchesService(service('Ginnastica posturale'), 'POSTU', false)).toBe(true)
    expect(matchesService(service('Attività motoria'), 'attivita', false)).toBe(true)
    expect(matchesService(service('Pilates'), 'yoga', false)).toBe(false)
    expect(matchesService(service('Pilates'), '   ', false)).toBe(true)
  })

  it('hides archived services unless the switch is on', () => {
    expect(matchesService(service('Posturale', true), '', false)).toBe(false)
    expect(matchesService(service('Posturale', true), '', true)).toBe(true)
  })

  it('orders by name ignoring accents and case', () => {
    const names = [service('pilates'), service('Àcqua gym'), service('Boxe')]
      .sort(byServiceName)
      .map((s) => s.name)
    expect(names).toEqual(['Àcqua gym', 'Boxe', 'pilates'])
  })
})
