import { editableMoney, formatCents, MONEY_PARSE_ERROR, parseMoney, tryParseMoney } from '../money'

/** Intl uses NBSP / narrow NBSP before €: compare with plain spaces. */
const plain = (value: string) => value.replace(/[\u00a0\u202f]/g, ' ')

describe('formatCents', () => {
  it('formats with thousands grouping like Swift Money.format', () => {
    expect(plain(formatCents(125000))).toBe('1.250,00 €')
    expect(plain(formatCents(1250))).toBe('12,50 €')
    expect(plain(formatCents(5))).toBe('0,05 €')
    expect(plain(formatCents(0))).toBe('0,00 €')
  })

  it('groups four-digit amounts too (useGrouping always)', () => {
    expect(plain(formatCents(100000))).toBe('1.000,00 €')
  })

  it('formats negatives', () => {
    expect(plain(formatCents(-125000))).toBe('-1.250,00 €')
    expect(plain(formatCents(-5))).toBe('-0,05 €')
  })
})

describe('parseMoney', () => {
  it.each([
    ['12', 1200],
    ['12,5', 1250],
    ['12.50', 1250],
    ['0,05', 5],
    [' 7 ', 700],
    ['1250,00', 125000],
  ])('accepts %j', (input, cents) => {
    expect(parseMoney(input)).toBe(cents)
  })

  it.each(['1.250,00', '12,345', 'abc', '', ',5', '12,', '-5', '1 250', '12,5a'])(
    'rejects %j with the Swift message',
    (input) => {
      expect(() => parseMoney(input)).toThrow(MONEY_PARSE_ERROR)
      expect(tryParseMoney(input)).toBeNull()
    },
  )
})

describe('editableMoney', () => {
  it('renders cents as an editable value', () => {
    expect(editableMoney(1250)).toBe('12,50')
    expect(editableMoney(5)).toBe('0,05')
    expect(editableMoney(125000)).toBe('1250,00')
    expect(editableMoney(-300)).toBe('-3,00')
  })

  it('round-trips with parseMoney', () => {
    for (const cents of [0, 1, 99, 100, 1250, 999999]) {
      expect(parseMoney(editableMoney(cents))).toBe(cents)
    }
  })
})
