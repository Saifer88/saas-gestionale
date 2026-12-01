import { key, phone, spaces } from '../text'

describe('text normalisation', () => {
  it('collapses whitespace', () => {
    expect(spaces('  Mario \t  Rossi\n')).toBe('Mario Rossi')
    expect(spaces('   ')).toBe('')
  })

  it('builds case and diacritic insensitive keys', () => {
    expect(key('Niccolò  Rossi')).toBe('niccolo rossi')
    expect(key('ÀÉÌÒÙ àèìòù')).toBe('aeiou aeiou')
    expect(key('Ｆｕｌｌ')).toBe('full')
  })

  it('keeps only letters, digits and + in phone keys', () => {
    expect(phone('+39 333-12 34.567')).toBe('+393331234567')
    expect(phone('(02) 1234')).toBe('021234')
  })
})
