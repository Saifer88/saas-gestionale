import { whatsappUrl } from '../whatsapp'

describe('whatsappUrl', () => {
  it.each([
    ['+39 333 123 4567', 'https://wa.me/393331234567'],
    ['0039 333 1234567', 'https://wa.me/393331234567'],
    ['333 123 4567', 'https://wa.me/393331234567'],
    ['+44 20 7946 0958', 'https://wa.me/442079460958'],
  ])('%s → %s', (phone, url) => {
    expect(whatsappUrl(phone)).toBe(url)
  })

  it('rejects numbers without enough digits', () => {
    expect(whatsappUrl('')).toBeNull()
    expect(whatsappUrl('12')).toBeNull()
  })
})
