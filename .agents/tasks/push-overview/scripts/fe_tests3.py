import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub

sub('src/mocks/__tests__/handlers.test.ts', [
    ("it('orders rates by sortOrder (GAP) and returns", "it('orders rates by sortOrder and returns"),
    ("""    await archiveServiceRate(created.id, rate.id)
    await archiveService(created.id)""", """    // The last active rate cannot be archived (409): add a second one first.
    await expect(archiveServiceRate(created.id, rate.id)).rejects.toMatchObject({ status: 409 })
    await addServiceRate(created.id, { name: 'Coppia', priceCents: 3000, durationMinutes: 75, sortOrder: 1 })
    await archiveServiceRate(created.id, rate.id)
    await archiveService(created.id)"""),
    ("""    expect(archived.rates).toEqual([expect.objectContaining({ priceCents: 2500, archived: true })])
    await restoreService(created.id)
    await restoreServiceRate(created.id, rate.id)
    const restored = await getService(created.id)
    expect(restored.archived).toBe(false)
    expect(restored.rates[0]?.archived).toBe(false)
  })""", """    expect(archived.rates).toEqual([
      expect.objectContaining({ name: 'Standard', priceCents: 2500, archived: true }),
      expect.objectContaining({ name: 'Coppia', archived: false }),
    ])
    await restoreService(created.id)
    await restoreServiceRate(created.id, rate.id)
    const restored = await getService(created.id)
    expect(restored.archived).toBe(false)
    expect(restored.rates.every((r) => !r.archived)).toBe(true)
  })

  it('saves a service with its rates atomically: upsert, archive unlisted, restore listed', async () => {
    const created = await createService({
      name: 'Yoga',
      description: '',
      durationMinutes: 75,
      colorHex: '',
      rates: [
        { name: 'Standard', priceCents: 2000, durationMinutes: 75, sortOrder: 0 },
        { name: 'Coppia', priceCents: 3500, durationMinutes: 90, sortOrder: 1 },
      ],
    })
    expect(created.rates.map((r) => [r.name, r.priceCents, r.sortOrder])).toEqual([
      ['Standard', 2000, 0],
      ['Coppia', 3500, 1],
    ])
    const [standard, couple] = created.rates
    const updated = await updateService(created.id, {
      name: 'Yoga flow',
      description: '',
      durationMinutes: 75,
      colorHex: '',
      rates: [
        { id: couple!.id, name: 'Coppia', priceCents: 3600, durationMinutes: 90, sortOrder: 0 },
        { name: 'Trio', priceCents: 4500, durationMinutes: 60, sortOrder: 1 },
      ],
    })
    expect(updated.name).toBe('Yoga flow')
    expect(updated.rates.map((r) => [r.name, r.archived, r.sortOrder])).toEqual([
      ['Coppia', false, 0],
      ['Trio', false, 1],
      ['Standard', true, 0],
    ])
    const restored = await updateService(created.id, {
      name: 'Yoga flow',
      description: '',
      durationMinutes: 75,
      colorHex: '',
      rates: [{ id: standard!.id, name: 'Standard', priceCents: 2000, sortOrder: 0 }],
    })
    expect(restored.rates.filter((r) => !r.archived).map((r) => r.name)).toEqual(['Standard'])
  })

  it('rejects an atomic save without rates, with duplicates or foreign ids, leaving the service unchanged', async () => {
    const before = await getService(seedIds.services.personal)
    const draft = { name: 'Cambiato', description: '', durationMinutes: 60, colorHex: '' }
    await expect(updateService(before.id, { ...draft, rates: [] })).rejects.toMatchObject({
      status: 400,
      apiError: { message: 'Inserisci almeno una tariffa.' },
    })
    await expect(
      updateService(before.id, {
        ...draft,
        rates: [
          { name: 'Singola', priceCents: 1, sortOrder: 0 },
          { name: ' singola ', priceCents: 2, sortOrder: 1 },
        ],
      }),
    ).rejects.toMatchObject({
      status: 400,
      apiError: { message: 'Inserisci nomi di tariffa non vuoti e distinti.' },
    })
    await expect(
      updateService(before.id, {
        ...draft,
        rates: [{ id: seedIds.rates.pilatesGroup, name: 'Altro', priceCents: 1, sortOrder: 0 }],
      }),
    ).rejects.toMatchObject({ status: 404 })
    expect(await getService(before.id)).toEqual(before)
  })"""),
    ("""      createService({ name: ' ', description: '', durationMinutes: 0, colorHex: '' }),""",
     """      createService({ name: ' ', description: '', durationMinutes: 0, colorHex: '' }),"""),
])
