import {
  compactName,
  fullName,
  isClientFilter,
  matchesClient,
  type SearchableClient,
} from '../search'

const martina: SearchableClient = {
  firstName: 'Martina',
  lastName: 'Rossi',
  email: 'martina.rossi@example.it',
  phone: '+39 333-123 4567',
  archived: false,
}
const niccolo: SearchableClient = {
  firstName: 'Niccolò',
  lastName: "D'Àngelo",
  email: '',
  phone: '',
  archived: true,
}

describe('ClientSearch.matches port', () => {
  it('matches everything with an empty or blank query', () => {
    expect(matchesClient(martina, '', 'active')).toBe(true)
    expect(matchesClient(martina, '   ', 'all')).toBe(true)
  })

  it('is case and diacritic insensitive in both directions', () => {
    expect(matchesClient(niccolo, 'niccolo', 'all')).toBe(true)
    expect(matchesClient(niccolo, "d'angelo", 'all')).toBe(true)
    expect(matchesClient(martina, 'MARTÌNA', 'all')).toBe(true)
  })

  it('requires every token, in any order, over name, email and phone', () => {
    expect(matchesClient(martina, 'rossi martina', 'all')).toBe(true)
    expect(matchesClient(martina, 'ross  example', 'all')).toBe(true)
    expect(matchesClient(martina, 'martina bianchi', 'all')).toBe(false)
  })

  it('matches numeric tokens on the phone digits', () => {
    expect(matchesClient(martina, '333 12', 'all')).toBe(true)
    expect(matchesClient(martina, '33312', 'all')).toBe(true)
    expect(matchesClient(martina, '333-1234', 'all')).toBe(true)
    expect(matchesClient(martina, '+39333', 'all')).toBe(true)
    expect(matchesClient(martina, '(333) 123', 'all')).toBe(true)
    expect(matchesClient(martina, '99999', 'all')).toBe(false)
    // Mixed tokens are not phone tokens.
    expect(matchesClient(martina, '33312x', 'all')).toBe(false)
  })

  it('applies the Attivi/Archiviati/Tutti filter before the query', () => {
    expect(matchesClient(martina, '', 'active')).toBe(true)
    expect(matchesClient(martina, '', 'archived')).toBe(false)
    expect(matchesClient(niccolo, '', 'active')).toBe(false)
    expect(matchesClient(niccolo, '', 'archived')).toBe(true)
    expect(matchesClient(niccolo, 'niccolo', 'active')).toBe(false)
    expect(matchesClient(niccolo, '', 'all')).toBe(true)
  })

  it('builds the full name with collapsed spaces', () => {
    expect(fullName({ firstName: ' Anna  Maria ', lastName: 'Rossi ' })).toBe('Anna Maria Rossi')
  })

  it('recognises filter values', () => {
    expect(isClientFilter('archived')).toBe(true)
    expect(isClientFilter('archiviati')).toBe(false)
    expect(isClientFilter(null)).toBe(false)
  })
})

describe('compactName', () => {
  it('keeps names up to 18 characters and cuts longer first names to initials', () => {
    expect(compactName({ firstName: 'Martina', lastName: 'Rossi' })).toBe('Martina Rossi')
    expect(compactName({ firstName: 'Alessandra', lastName: 'Bianchi' })).toBe('Alessandra Bianchi')
    expect(compactName({ firstName: 'Margherita', lastName: 'Lombardi' })).toBe('M. Lombardi')
    expect(compactName({ firstName: ' maria  grazia', lastName: 'Esposito' })).toBe(
      'M. G. Esposito',
    )
    expect(compactName({ firstName: 'Bartolomeo', lastName: '' })).toBe('Bartolomeo')
  })
})
