import type { LessonPackage } from '@/api/types'
import { MONEY_PARSE_ERROR } from '@/lib/money'
import {
  initialPackageValues,
  lastUsableDay,
  packageToValues,
  sameValues,
  timeExpiryDay,
  toPurchaseDto,
  toUpdateDto,
  validatePackage,
  withAccounting,
  withPaymentMethod,
  type PackageFormValues,
} from '../draft'

const NOW = new Date(2025, 2, 12, 10, 30)
const CLIENT = 'c1e00000-0000-4000-8000-000000000001'
const SERVICE = '5e7a1c10-0000-4000-8000-000000000001'

function values(overrides: Partial<PackageFormValues> = {}): PackageFormValues {
  return {
    ...initialPackageValues({ clientId: CLIENT, now: NOW }),
    serviceId: SERVICE,
    price: '400',
    ...overrides,
  }
}

const stored: LessonPackage = {
  id: '9ac00000-0000-4000-8000-000000000002',
  clientId: CLIENT,
  serviceId: SERVICE,
  purchasedOn: '2025-01-10T17:00:00',
  priceCents: 40000,
  paid: true,
  capacity: 10,
  expiresOn: '2025-06-30T23:59:59',
  notes: 'Rinnovo',
  paymentMethod: 'CARD',
  invoiceDate: null,
  black: false,
  kind: 'LESSONS',
  usedCredits: 4,
  remainingCredits: 6,
  bookedCredits: 0,
}

describe('package draft', () => {
  it('starts like Swift: 10 lessons, cash, "Nero", today, no expiry', () => {
    const initial = initialPackageValues({ now: NOW })
    expect(initial).toMatchObject({
      kind: 'LESSONS',
      clientId: null,
      serviceId: null,
      capacity: 10,
      hasExpiry: false,
      durationMonths: 1,
      paymentMethod: 'CASH',
      black: true,
      accountingTouched: false,
      paid: false,
      purchaseDay: '2025-03-12',
    })
    expect(initialPackageValues({ kind: 'TIME', clientId: CLIENT, now: NOW })).toMatchObject({
      kind: 'TIME',
      clientId: CLIENT,
    })
  })

  it('Bianco/Nero follows the payment method until the user picks one', () => {
    let form = withPaymentMethod(values(), 'CARD')
    expect(form.black).toBe(false)
    form = withPaymentMethod(form, 'CASH')
    expect(form.black).toBe(true)
    form = withAccounting(form, false)
    expect(form.accountingTouched).toBe(true)
    form = withPaymentMethod(form, 'CASH')
    expect(form.black).toBe(false)
    // Edit keeps the stored choice whatever the method.
    expect(withPaymentMethod(packageToValues(stored), 'CASH').black).toBe(false)
  })

  it('computes the TIME expiry by months, clamped to the month end', () => {
    expect(timeExpiryDay('2025-03-12', 1)).toBe('2025-04-12')
    expect(timeExpiryDay('2025-03-12', 3)).toBe('2025-06-12')
    expect(timeExpiryDay('2025-03-12', 6)).toBe('2025-09-12')
    expect(timeExpiryDay('2025-01-31', 1)).toBe('2025-02-28')
    expect(timeExpiryDay('2024-08-31', 6)).toBe('2025-02-28')
    expect(timeExpiryDay('', 1)).toBeNull()
    expect(lastUsableDay(values({ kind: 'TIME', durationMonths: 3 }))).toBe('2025-06-12')
    expect(lastUsableDay(values())).toBeNull()
    expect(lastUsableDay(values({ hasExpiry: true, expiryDay: '2025-05-01' }))).toBe('2025-05-01')
  })

  it('validates with the Swift messages', () => {
    const empty = initialPackageValues({ now: NOW })
    expect(validatePackage(empty)).toEqual({
      clientId: 'Seleziona un cliente attivo.',
      serviceId: 'Seleziona un servizio.',
      price: MONEY_PARSE_ERROR,
    })
    expect(validatePackage(values({ capacity: 0 })).capacity).toBe(
      'Il numero di lezioni deve essere compreso tra 1 e 1000.',
    )
    expect(validatePackage(values({ capacity: 1001 })).capacity).toBe(
      'Il numero di lezioni deve essere compreso tra 1 e 1000.',
    )
    // TIME packages have no lesson count to validate.
    expect(validatePackage(values({ kind: 'TIME', capacity: 0 })).capacity).toBeUndefined()
    expect(validatePackage(values({ price: '1.250,00' })).price).toBe(MONEY_PARSE_ERROR)
    expect(validatePackage(values())).toEqual({})
  })

  it('rejects archived clients, a capacity under the used lessons and bad dates', () => {
    expect(validatePackage(values(), { activeClientIds: new Set() }).clientId).toBe(
      'Seleziona un cliente attivo.',
    )
    const edit = packageToValues(stored)
    expect(validatePackage({ ...edit, capacity: 3 }, { editing: true, usedCredits: 4 })).toEqual({
      capacity: 'Il numero di lezioni non può essere inferiore a quelle già utilizzate (4).',
    })
    expect(validatePackage(values({ purchaseDay: '' })).purchaseDay).toBe(
      'Inserisci una data valida.',
    )
    expect(validatePackage(values({ hasExpiry: true, expiryDay: '2025-03-01' })).expiryDay).toBe(
      "L'ultimo giorno utilizzabile non può precedere la data di acquisto.",
    )
    // The expiry is not checked when the switch is off.
    expect(validatePackage(values({ hasExpiry: false, expiryDay: '' })).expiryDay).toBeUndefined()
  })

  it('builds the purchase DTO: inclusive expiry at 23:59:59, capacity only for LESSONS', () => {
    expect(toPurchaseDto(values({ notes: '  Promo  ' }))).toEqual({
      clientId: CLIENT,
      serviceId: SERVICE,
      kind: 'LESSONS',
      purchasedOn: '2025-03-12T00:00:00',
      priceCents: 40000,
      paid: false,
      capacity: 10,
      expiresOn: null,
      notes: 'Promo',
      paymentMethod: 'CASH',
      invoiceDate: null,
      black: true,
    })
    expect(
      toPurchaseDto(values({ capacity: 5, hasExpiry: true, expiryDay: '2025-06-30' })),
    ).toMatchObject({ capacity: 5, expiresOn: '2025-06-30T23:59:59' })

    const time = toPurchaseDto(
      values({ kind: 'TIME', durationMonths: 3, paymentMethod: 'TRANSFER', black: false }),
    )
    expect(time).not.toHaveProperty('capacity')
    expect(time).toMatchObject({
      kind: 'TIME',
      expiresOn: '2025-06-12T23:59:59',
      paymentMethod: 'TRANSFER',
      black: false,
    })
  })

  it('maps a stored package to the form and back to the update DTO', () => {
    const edit = packageToValues(stored)
    expect(edit).toMatchObject({
      price: '400,00',
      capacity: 10,
      hasExpiry: true,
      expiryDay: '2025-06-30',
      durationMonths: null,
      purchaseDay: '2025-01-10',
      accountingTouched: true,
    })
    // Same purchase day: the original time of day is kept.
    expect(toUpdateDto({ ...edit, price: '380' }, stored)).toEqual({
      purchasedOn: '2025-01-10T17:00:00',
      priceCents: 38000,
      paid: true,
      capacity: 10,
      expiresOn: '2025-06-30T23:59:59',
      notes: 'Rinnovo',
      paymentMethod: 'CARD',
      black: false,
    })
    expect(
      toUpdateDto({ ...edit, purchaseDay: '2025-01-12', hasExpiry: false }, stored),
    ).toMatchObject({ purchasedOn: '2025-01-12T00:00:00', expiresOn: null })

    const timePkg: LessonPackage = { ...stored, kind: 'TIME', capacity: 10 }
    const timeEdit = packageToValues(timePkg)
    expect(timeEdit.hasExpiry).toBe(true)
    expect(toUpdateDto({ ...timeEdit, expiryDay: '2025-07-31' }, timePkg)).toMatchObject({
      capacity: 10,
      expiresOn: '2025-07-31T23:59:59',
    })
  })

  it('ignores the accounting "touched" flag in the dirty check', () => {
    const a = values()
    expect(sameValues(a, { ...a, accountingTouched: true })).toBe(true)
    expect(sameValues(a, { ...a, price: '401' })).toBe(false)
  })
})
