import { findDuplicates, hasDuplicate, type DuplicateCandidate } from '../duplicates'

const clients: DuplicateCandidate[] = [
  {
    id: 'a',
    firstName: 'Niccolò',
    lastName: 'Zanardelli',
    phone: '+39 347 765 4321',
    email: 'niccolo@example.it',
  },
  { id: 'b', firstName: 'Anna', lastName: 'Rossi', phone: '', email: '' },
]

const blank = { firstName: 'Nuova', lastName: 'Cliente', phone: '', email: '' }

describe('ClientRepository.hasDuplicate port', () => {
  it('matches the same first and last name, case and diacritic insensitive', () => {
    expect(hasDuplicate({ ...blank, firstName: 'niccolo', lastName: 'ZANARDELLI' }, clients)).toBe(
      true,
    )
    // Same first name only is not a duplicate.
    expect(hasDuplicate({ ...blank, firstName: 'Niccolò' }, clients)).toBe(false)
  })

  it('matches the same phone digits whatever the formatting', () => {
    expect(hasDuplicate({ ...blank, phone: '+393477654321' }, clients)).toBe(true)
    expect(hasDuplicate({ ...blank, phone: '347 765 4321' }, clients)).toBe(false)
  })

  it('matches the same email case-insensitively', () => {
    expect(hasDuplicate({ ...blank, email: 'NICCOLO@example.it' }, clients)).toBe(true)
  })

  it('ignores empty phone and email', () => {
    // Anna has no phone/email: an empty draft phone/email must not match her.
    expect(findDuplicates(blank, clients)).toEqual([])
  })

  it('excludes the client being edited', () => {
    const self = { firstName: 'Anna', lastName: 'Rossi', phone: '', email: '' }
    expect(hasDuplicate(self, clients)).toBe(true)
    expect(hasDuplicate(self, clients, 'b')).toBe(false)
  })

  it('returns every match', () => {
    const draft = { firstName: 'Anna', lastName: 'Rossi', phone: '', email: 'niccolo@example.it' }
    expect(findDuplicates(draft, clients).map((c) => c.id)).toEqual(['a', 'b'])
  })
})
