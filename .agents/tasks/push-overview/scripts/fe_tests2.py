p = 'src/features/services/domain/__tests__/draft.test.ts'
s = open(p).read()

s = s.replace("  planSave,\n", "").replace("import {\n  formValues,", "import {\n  buildServiceDraft,\n  formValues,", 1)
s = s.replace("    durationMinutes: 60,\n    archived: false,\n    ...overrides,\n  }\n}",
              "    durationMinutes: 60,\n    sortOrder: 0,\n    archived: false,\n    ...overrides,\n  }\n}", 1)

a = s.index("describe('orderedRates'")
b = s.index("describe('editing helpers'")
s = s[:a] + """describe('orderedRates', () => {
  it('orders by sortOrder and keeps the server order on ties', () => {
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
""" + s[b:]

a = s.index("describe('planSave'")
s = s[:a] + """describe('buildServiceDraft', () => {
  it('a new service lists every rate with sortOrder = position and no id', () => {
    const values = { ...withServiceDuration(formValues(undefined, 'Standard'), 75), name: ' Yoga ' }
    const second = newRate('Coppia', 75)
    values.rates = [
      { ...values.rates[0]!, price: '20' },
      { ...second, price: '35,50', durationMinutes: 90 },
    ]
    expect(buildServiceDraft(undefined, values, valid(values))).toEqual({
      name: 'Yoga',
      description: '',
      durationMinutes: 75,
      colorHex: '',
      rates: [
        { name: 'Standard', priceCents: 2000, durationMinutes: 75, sortOrder: 0 },
        { name: 'Coppia', priceCents: 3550, durationMinutes: 90, sortOrder: 1 },
      ],
    })
  })

  it('keeps description and colour and sends the saved ids of unchanged rates', () => {
    const original = service()
    const values = formValues(original, 'Standard')
    expect(buildServiceDraft(original, values, valid(values))).toEqual({
      name: 'Pilates',
      description: 'Matwork',
      durationMinutes: 60,
      colorHex: '#178F86',
      rates: [
        { id: 'a', name: 'Gruppo', priceCents: 1500, durationMinutes: 60, sortOrder: 0 },
        { id: 'b', name: 'Individuale', priceCents: 4500, durationMinutes: 60, sortOrder: 1 },
      ],
    })
  })

  it('edits, removes (omitted = archived), restores (listed archived id) and adds rates', () => {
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
    expect(buildServiceDraft(original, values, valid(values))).toEqual({
      name: 'Pilates matwork',
      description: 'Matwork',
      durationMinutes: 60,
      colorHex: '#178F86',
      rates: [
        { id: 'a', name: 'Gruppo', priceCents: 1600, durationMinutes: 60, sortOrder: 0 },
        { id: 'c', name: 'Promo', priceCents: 1000, durationMinutes: 60, sortOrder: 1 },
        { name: 'Coppia', priceCents: 3000, durationMinutes: 60, sortOrder: 2 },
      ],
    })
  })
})
"""
open(p, 'w').write(s)
print('ok')
