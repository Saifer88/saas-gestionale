import type { ServiceRate, TrainingService } from '@/api/types'
import {
  formValues,
  newRate,
  orderedRates,
  planSave,
  removeRate,
  restoreRate,
  sameValues,
  validateService,
  withServiceDuration,
  type ServiceFormValues,
} from '../draft'

function rate(id: string, overrides: Partial<ServiceRate> = {}): ServiceRate {
  return {
    id,
    serviceId: 'svc',
    name: `Tariffa ${id}`,
    priceCents: 1000,
    durationMinutes: 60,
    archived: false,
    ...overrides,
  }
}

function service(overrides: Partial<TrainingService> = {}): TrainingService {
  return {
    id: 'svc',
    name: 'Pilates',
    description: 'Matwork',
    durationMinutes: 60,
    colorHex: '#178F86',
    archived: false,
    rates: [
      rate('a', { name: 'Gruppo', priceCents: 1500, sortOrder: 0 }),
      rate('b', { name: 'Individuale', priceCents: 4500, sortOrder: 1 }),
      rate('c', { name: 'Promo', priceCents: 1000, sortOrder: 2, archived: true }),
    ],
    ...overrides,
  }
}

function valid(values: ServiceFormValues) {
  const result = validateService(values)
  expect(result.valid).toBe(true)
  return result.cents
}

describe('formValues', () => {
  it('starts a new service like Swift: 60 minutes and one "Standard" rate', () => {
    const values = formValues(undefined, 'Standard')
    expect(values.name).toBe('')
    expect(values.durationMinutes).toBe(60)
    expect(values.rates).toHaveLength(1)
    expect(values.rates[0]).toMatchObject({
      id: null,
      name: 'Standard',
      price: '',
      durationMinutes: 60,
    })
    expect(values.archivedRates).toEqual([])
  })

  it('splits active and archived rates in sortOrder order with editable prices', () => {
    const values = formValues(service(), 'Standard')
    expect(values.rates.map((r) => [r.id, r.name, r.price])).toEqual([
      ['a', 'Gruppo', '15,00'],
      ['b', 'Individuale', '45,00'],
    ])
    expect(values.archivedRates.map((r) => r.id)).toEqual(['c'])
  })

  it('gives a service without active rates one new rate', () => {
    const values = formValues(service({ rates: [rate('x', { archived: true })] }), 'Standard')
    expect(values.rates).toHaveLength(1)
    expect(values.rates[0]?.id).toBeNull()
  })
})

describe('orderedRates', () => {
  it('uses sortOrder when present and keeps the server order otherwise', () => {
    expect(
      orderedRates([rate('x', { sortOrder: 2 }), rate('y', { sortOrder: 0 })]).map((r) => r.id),
    ).toEqual(['y', 'x'])
    expect(
      orderedRates([rate('p', { priceCents: 100 }), rate('q', { priceCents: 50 })]).map(
        (r) => r.id,
      ),
    ).toEqual(['p', 'q'])
  })
})

describe('editing helpers', () => {
  it('rates that followed the service duration keep following it', () => {
    const values = formValues(service(), 'Standard')
    const custom = {
      ...values,
      rates: values.rates.map((r, i) => (i === 1 ? { ...r, durationMinutes: 45 } : r)),
    }
    const changed = withServiceDuration(custom, 50)
    expect(changed.durationMinutes).toBe(50)
    expect(changed.rates.map((r) => r.durationMinutes)).toEqual([50, 45])
  })

  it('removing a saved rate archives it, a new rate just disappears, the last one stays', () => {
    let values = formValues(service(), 'Standard')
    const added = newRate('Coppia', 60)
    values = { ...values, rates: [...values.rates, added] }
    values = removeRate(values, added.key)
    expect(values.rates.map((r) => r.id)).toEqual(['a', 'b'])
    expect(values.archivedRates.map((r) => r.id)).toEqual(['c'])
    values = removeRate(values, 'b')
    expect(values.archivedRates.map((r) => r.id)).toEqual(['c', 'b'])
    expect(removeRate(values, 'a')).toBe(values)
    values = restoreRate(values, 'c')
    expect(values.rates.map((r) => r.id)).toEqual(['a', 'c'])
  })

  it('sameValues detects edits', () => {
    const values = formValues(service(), 'Standard')
    expect(sameValues(values, formValues(service(), 'Standard'))).toBe(true)
    expect(sameValues(values, { ...values, name: 'Yoga' })).toBe(false)
    expect(sameValues(values, removeRate(values, 'b'))).toBe(false)
  })
})

describe('validateService (Swift saveService checks)', () => {
  it('requires the service name', () => {
    const values = { ...formValues(undefined, 'Standard'), name: '   ' }
    values.rates = values.rates.map((r) => ({ ...r, price: '10' }))
    expect(validateService(values)).toMatchObject({ valid: false, name: 'missingName' })
  })

  it('requires non-empty, distinct rate names (case and accent insensitive)', () => {
    const values = formValues(service(), 'Standard')
    const keys = values.rates.map((r) => r.key)
    const withNames = (first: string, second: string) => ({
      ...values,
      rates: values.rates.map((r, i) => ({ ...r, name: i === 0 ? first : second })),
    })
    expect(validateService(withNames(' ', 'Individuale')).rates[keys[0] ?? '']).toEqual({
      name: 'missingRateName',
    })
    expect(validateService(withNames('Più persone', 'piu  PERSONE')).rates[keys[1] ?? '']).toEqual({
      name: 'duplicateRateName',
    })
  })

  it('parses prices with Swift Money.parse into integer cents', () => {
    const values = formValues(service(), 'Standard')
    const [first, second] = values.rates
    const priced = (a: string, b: string) => ({
      ...values,
      rates: values.rates.map((r, i) => ({ ...r, price: i === 0 ? a : b })),
    })
    expect(validateService(priced('1.250,00', '12,345')).rates).toEqual({
      [first?.key ?? '']: { price: 'invalidPrice' },
      [second?.key ?? '']: { price: 'invalidPrice' },
    })
    expect(validateService(priced('', '-5')).valid).toBe(false)
    expect(valid(priced('0', '12,5'))).toEqual({ [first?.key ?? '']: 0, [second?.key ?? '']: 1250 })
  })

  it('checks durations against the stepper range', () => {
    const values = formValues(service(), 'Standard')
    expect(validateService({ ...values, durationMinutes: 0 }).duration).toBe('invalidDuration')
    expect(validateService({ ...values, durationMinutes: 481 }).duration).toBe('invalidDuration')
    expect(validateService({ ...values, durationMinutes: 480 }).duration).toBeUndefined()
  })

  it('requires at least one rate', () => {
    const values = { ...formValues(service(), 'Standard'), rates: [] }
    expect(validateService(values)).toMatchObject({ valid: false, form: 'noRates' })
  })
})

describe('planSave', () => {
  it('creates the service and then each rate with sortOrder = position', () => {
    const values = { ...withServiceDuration(formValues(undefined, 'Standard'), 75), name: ' Yoga ' }
    const second = newRate('Coppia', 75)
    values.rates = [
      { ...values.rates[0]!, price: '20' },
      { ...second, price: '35,50', durationMinutes: 90 },
    ]
    const plan = planSave(undefined, values, valid(values))
    expect(plan).toEqual([
      {
        kind: 'createService',
        draft: { name: 'Yoga', description: '', durationMinutes: 75, colorHex: '' },
      },
      {
        kind: 'createRate',
        key: values.rates[0]?.key,
        draft: { name: 'Standard', priceCents: 2000, durationMinutes: 75, sortOrder: 0 },
      },
      {
        kind: 'createRate',
        key: second.key,
        draft: { name: 'Coppia', priceCents: 3550, durationMinutes: 90, sortOrder: 1 },
      },
    ])
  })

  it('sends nothing when nothing changed', () => {
    const original = service()
    const values = formValues(original, 'Standard')
    expect(planSave(original, values, valid(values))).toEqual([])
  })

  it('without sortOrder (real backend) the current position is not a change', () => {
    const original = service({ rates: service().rates.map(({ sortOrder: _omit, ...r }) => r) })
    const values = formValues(original, 'Standard')
    expect(planSave(original, values, valid(values))).toEqual([])
  })

  it('updates the service and changed rates, restores, adds and archives', () => {
    const original = service()
    let values = formValues(original, 'Standard')
    values = { ...values, name: 'Pilates matwork' }
    values = {
      ...values,
      rates: values.rates.map((r) => (r.id === 'a' ? { ...r, price: '16' } : r)),
    }
    values = removeRate(values, 'b')
    values = restoreRate(values, 'c')
    const added = newRate(' Coppia ', 60)
    values = { ...values, rates: [...values.rates, { ...added, price: '30' }] }
    expect(planSave(original, values, valid(values))).toEqual([
      {
        kind: 'updateService',
        draft: {
          name: 'Pilates matwork',
          description: 'Matwork',
          durationMinutes: 60,
          colorHex: '#178F86',
        },
      },
      { kind: 'restoreRate', rateId: 'c' },
      {
        kind: 'updateRate',
        rateId: 'a',
        draft: { name: 'Gruppo', priceCents: 1600, durationMinutes: 60, sortOrder: 0 },
      },
      {
        kind: 'updateRate',
        rateId: 'c',
        draft: { name: 'Promo', priceCents: 1000, durationMinutes: 60, sortOrder: 1 },
      },
      {
        kind: 'createRate',
        key: added.key,
        draft: { name: 'Coppia', priceCents: 3000, durationMinutes: 60, sortOrder: 2 },
      },
      { kind: 'archiveRate', rateId: 'b' },
    ])
  })
})
