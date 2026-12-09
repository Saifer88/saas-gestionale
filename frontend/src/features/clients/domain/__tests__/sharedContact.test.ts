import {
  contactFromShared,
  parseVCard,
  phonesInText,
  readSharedContact,
  sharedContactSearch,
} from '../sharedContact'

describe('parseVCard', () => {
  it('reads the WhatsApp Android vCard: structured name, waid number, folded lines', () => {
    const card = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'N:Rossi;Martina;;;',
      'FN:Martina Rossi',
      'TEL;type=CELL;type=VOICE;waid=393331234567:+39 333 123 4',
      ' 567',
      'END:VCARD',
    ].join('\r\n')
    expect(parseVCard(card)).toEqual({
      firstName: 'Martina',
      lastName: 'Rossi',
      phones: ['+39 333 123 4567'],
    })
  })

  it('handles vCard 4 tel: URIs, Apple item groups, duplicates and quoted-printable names', () => {
    const card = [
      'BEGIN:VCARD',
      'VERSION:2.1',
      'FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Niccol=C3=B2 Zanardelli',
      'item1.TEL;TYPE=CELL:+393477654321',
      'TEL;VALUE=uri:tel:+39-347-765-4321',
      'TEL:0805 123456',
      'END:VCARD',
    ].join('\n')
    expect(parseVCard(card)).toEqual({
      firstName: 'Niccolò',
      lastName: 'Zanardelli',
      phones: ['+393477654321', '0805 123456'],
    })
  })

  it('is null for text that is not a vCard', () => {
    expect(parseVCard('Ciao Paola')).toBeNull()
  })
})

describe('phonesInText', () => {
  it('finds numbers but not dates or short codes', () => {
    expect(phonesInText('Chiamami al +39 333 123 4567 dopo il 2026-12-09, codice 1234')).toEqual([
      '+39 333 123 4567',
    ])
  })
})

describe('shared contact round trip', () => {
  it('merges vCard files and text, then survives the redirect URL', () => {
    const contact = contactFromShared([
      'BEGIN:VCARD\nFN:Ada Lovelace\nTEL:+44 20 7946 0958\nEND:VCARD',
      'Numero di Ada: +44 20 7946 0958 oppure 347 000 1122',
    ])
    expect(contact).toEqual({
      firstName: 'Ada',
      lastName: 'Lovelace',
      phones: ['+44 20 7946 0958', '347 000 1122'],
    })
    expect(readSharedContact(new URLSearchParams(sharedContactSearch(contact)))).toEqual(contact)
  })
})
