import {
  archiveClient,
  createClient,
  getClient,
  listClients,
  restoreClient,
  updateClient,
} from '@/api/clients'
import {
  createExpense,
  deleteExpense,
  getExpense,
  listExpenses,
  updateExpense,
} from '@/api/expenses'
import { ApiRequestError } from '@/api/http'
import {
  addServiceRate,
  archiveService,
  archiveServiceRate,
  createService,
  getService,
  listServices,
  restoreService,
  restoreServiceRate,
  updateService,
  updateServiceRate,
} from '@/api/services'
import type { ExpenseDraft } from '@/api/types'
import { seedIds } from '@/mocks/seed'
import { signIn } from '@/test/utils'

const draft = (overrides = {}) => ({
  firstName: '  Anna ',
  lastName: 'Verdi',
  phone: '+39 333 000 0000',
  email: 'anna.verdi@example.it',
  taxCode: '',
  billingAddress: '',
  notes: '',
  anamnesis: '',
  physicalAnalysis: '',
  ...overrides,
})

beforeEach(() => {
  signIn()
})

describe('client handlers', () => {
  it('lists active clients by surname, and archived/all with the status gap param', async () => {
    const active = await listClients('active')
    expect(active.length).toBe(12)
    expect(active.every((c) => !c.archived)).toBe(true)
    expect(active[0]?.lastName).toBe('Bruno')

    const archived = await listClients('archived')
    expect(archived.map((c) => c.lastName).sort()).toEqual(['Costa', 'Giordano'])
    expect((await listClients('all')).length).toBe(14)
  })

  it('creates a client (201) and returns the full profile', async () => {
    const created = await createClient(draft({ preferredServiceId: seedIds.services.pilates }))
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(created.firstName).toBe('Anna')
    expect(created.balanceCents).toBe(0)
    expect(created.history).toEqual([])
    expect(created.preferredServiceId).toBe(seedIds.services.pilates)
    expect(await getClient(created.id)).toMatchObject({ lastName: 'Verdi' })
  })

  it('rejects a blank name with a Bean-Validation-like 400', async () => {
    const error = (await createClient(draft({ firstName: '   ' })).catch(
      (e: unknown) => e,
    )) as ApiRequestError
    expect(error).toBeInstanceOf(ApiRequestError)
    expect(error.status).toBe(400)
    expect(error.apiError?.error).toBe('Validation Failed')
    expect(error.details).toEqual(['create.draft.firstName: must not be blank'])
  })

  it('updates a client; empty strings clear, missing strings are kept', async () => {
    const id = seedIds.clients.martina
    const updated = await updateClient(id, { firstName: 'Martina', lastName: 'Rossi', phone: '' })
    expect(updated.phone).toBe('')
    expect(updated.email).toBe('martina.rossi@example.it')
  })

  it('archives and restores a client', async () => {
    const id = seedIds.clients.andrea
    await expect(archiveClient(id)).resolves.toBeUndefined()
    expect((await getClient(id)).archived).toBe(true)
    expect((await listClients('active')).some((c) => c.id === id)).toBe(false)

    await expect(restoreClient(id)).resolves.toBeUndefined()
    expect((await getClient(id)).archived).toBe(false)
  })

  it('answers 404 with an ApiError for unknown ids', async () => {
    const error = (await getClient('00000000-0000-4000-8000-000000000000').catch(
      (e: unknown) => e,
    )) as ApiRequestError
    expect(error.status).toBe(404)
    expect(error.apiError?.error).toBe('Not Found')
  })

  it('serves the anamnesis in the Swift array format and legacy text as is', async () => {
    const swift = await getClient(seedIds.clients.martina)
    const versions = JSON.parse(swift.anamnesis) as { id: string; date: number; values: object }[]
    expect(versions).toHaveLength(2)
    expect(versions[0]?.id).toMatch(/^[0-9A-F-]{36}$/)
    expect(typeof versions[0]?.date).toBe('number')
    expect((await getClient(seedIds.clients.niccolo)).anamnesis).toMatch(/^Mal di schiena/)
  })

  it('requires authentication', async () => {
    localStorage.clear()
    await expect(listClients()).rejects.toMatchObject({ status: 401 })
  })
})

describe('expense handlers', () => {
  const expenseDraft = (overrides: Partial<ExpenseDraft> = {}): ExpenseDraft => ({
    name: 'Fasce elastiche',
    date: '2025-03-12T00:00:00',
    amountCents: 1250,
    kind: 'ONE_TIME',
    sourceKey: '',
    personal: false,
    taxPayment: false,
    endDate: null,
    ...overrides,
  })

  it('lists newest first and filters by inclusive from/to days', async () => {
    const all = await listExpenses()
    expect(all.length).toBe(17)
    const dates = all.map((e) => e.date)
    expect([...dates].sort().reverse()).toEqual(dates)

    const day = all[0]!.date.slice(0, 10)
    const sameDay = await listExpenses({ from: day, to: day })
    expect(sameDay.length).toBeGreaterThan(0)
    expect(sameDay.every((e) => e.date.startsWith(day))).toBe(true)
  })

  it('supports create, read, update and delete', async () => {
    const created = await createExpense(expenseDraft())
    expect(created).toMatchObject({ name: 'Fasce elastiche', amountCents: 1250, kind: 'ONE_TIME' })
    expect(await getExpense(created.id)).toEqual(created)

    const updated = await updateExpense(
      created.id,
      expenseDraft({ amountCents: 990, kind: 'RECURRING' }),
    )
    expect(updated).toMatchObject({ id: created.id, amountCents: 990, kind: 'RECURRING' })

    await expect(deleteExpense(created.id)).resolves.toBeUndefined()
    await expect(getExpense(created.id)).rejects.toMatchObject({ status: 404 })
  })

  it('validates the draft like ExpenseDraftDto', async () => {
    const error = (await createExpense(expenseDraft({ name: ' ', amountCents: -1 })).catch(
      (e: unknown) => e,
    )) as ApiRequestError
    expect(error.status).toBe(400)
    expect(error.details).toEqual([
      'create.draft.amountCents: must be greater than or equal to 0',
      'create.draft.name: must not be blank',
    ])
  })

  it('stores endDate only for recurring expenses and validates its format', async () => {
    const recurring = await createExpense(
      expenseDraft({ kind: 'RECURRING', endDate: '2025-12-31' }),
    )
    expect(recurring.endDate).toBe('2025-12-31')
    const oneTime = await createExpense(expenseDraft({ endDate: '2025-12-31' }))
    expect(oneTime.endDate).toBeNull()
    const cleared = await updateExpense(recurring.id, expenseDraft({ kind: 'RECURRING' }))
    expect(cleared.endDate).toBeNull()
    const error = (await createExpense(expenseDraft({ endDate: 'domani' })).catch(
      (e: unknown) => e,
    )) as ApiRequestError
    expect(error.status).toBe(400)
  })

  it('projects a paid €400 card package as a read-only €5.70 fee; rejects forged sources', async () => {
    const fee = (await listExpenses()).find((e) => e.amountCents === 570)!
    expect(await getExpense(fee.id)).toEqual(fee)
    expect(fee).toMatchObject({ kind: 'ONE_TIME', personal: false })
    await expect(updateExpense(fee.id, expenseDraft())).rejects.toMatchObject({ status: 409 })
    await expect(deleteExpense(fee.id)).rejects.toMatchObject({ status: 409 })
    await expect(
      createExpense(expenseDraft({ sourceKey: fee.sourceKey.toUpperCase() })),
    ).rejects.toMatchObject({ status: 400 })
  })
})

describe('service handlers', () => {
  it('hides archived services and rates unless asked', async () => {
    const active = await listServices()
    expect(active.map((s) => s.name)).toEqual(['Personal training', 'Pilates'])
    expect(active.flatMap((s) => s.rates).some((r) => r.archived)).toBe(false)

    const all = await listServices(true)
    expect(all.map((s) => s.name)).toEqual(['Personal training', 'Pilates', 'Posturale'])
    expect(all.flatMap((s) => s.rates).some((r) => r.archived)).toBe(true)
  })

  it('orders rates by sortOrder and returns archived rates in the detail', async () => {
    const personal = await getService(seedIds.services.personal)
    expect(personal.rates.map((r) => r.id)).toEqual([
      seedIds.rates.personal60,
      seedIds.rates.personal45,
    ])
    const pilates = await getService(seedIds.services.pilates)
    expect(pilates.rates.some((r) => r.archived)).toBe(true)
  })

  it('creates, updates, archives and restores services and rates (soft delete only)', async () => {
    const created = await createService({
      name: 'Yoga',
      description: '',
      durationMinutes: 75,
      colorHex: '',
    })
    expect(created).toMatchObject({ name: 'Yoga', durationMinutes: 75, archived: false, rates: [] })
    const rate = await addServiceRate(created.id, {
      name: 'Standard',
      priceCents: 2000,
      durationMinutes: 75,
      sortOrder: 0,
    })
    expect(rate).toMatchObject({ serviceId: created.id, priceCents: 2000, sortOrder: 0 })
    // Without `rates` only the service fields change.
    await updateService(created.id, {
      name: 'Yoga flow',
      description: '',
      durationMinutes: 75,
      colorHex: '',
    })
    await updateServiceRate(created.id, rate.id, {
      name: 'Standard',
      priceCents: 2500,
      durationMinutes: 60,
      sortOrder: 0,
    })
    // The last active rate cannot be archived (409): add a second one first.
    await expect(archiveServiceRate(created.id, rate.id)).rejects.toMatchObject({ status: 409 })
    await addServiceRate(created.id, {
      name: 'Coppia',
      priceCents: 3000,
      durationMinutes: 75,
      sortOrder: 1,
    })
    await archiveServiceRate(created.id, rate.id)
    await archiveService(created.id)
    expect((await listServices()).some((s) => s.id === created.id)).toBe(false)
    const archived = await getService(created.id)
    expect(archived).toMatchObject({ name: 'Yoga flow', archived: true })
    expect(archived.rates).toEqual([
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
    // Archived rates included, by sortOrder then price.
    expect(updated.rates.map((r) => [r.name, r.archived, r.sortOrder])).toEqual([
      ['Standard', true, 0],
      ['Coppia', false, 0],
      ['Trio', false, 1],
    ])
    const restored = await updateService(created.id, {
      name: 'Yoga flow',
      description: '',
      durationMinutes: 75,
      colorHex: '',
      rates: [
        { id: standard!.id, name: 'Standard', priceCents: 2000, durationMinutes: 75, sortOrder: 0 },
      ],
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
          { name: 'Singola', priceCents: 1, durationMinutes: 60, sortOrder: 0 },
          { name: ' singola ', priceCents: 2, durationMinutes: 60, sortOrder: 1 },
        ],
      }),
    ).rejects.toMatchObject({
      status: 400,
      apiError: { message: 'Inserire nomi di tariffa non vuoti e distinti.' },
    })
    await expect(
      updateService(before.id, {
        ...draft,
        rates: [
          {
            id: seedIds.rates.pilatesGroup,
            name: 'Altro',
            priceCents: 1,
            durationMinutes: 60,
            sortOrder: 0,
          },
        ],
      }),
    ).rejects.toMatchObject({ status: 404 })
    expect(await getService(before.id)).toEqual(before)
  })

  it('mirrors Bean Validation and 404s', async () => {
    await expect(
      createService({ name: ' ', description: '', durationMinutes: 0, colorHex: '' }),
    ).rejects.toMatchObject({
      status: 400,
      apiError: {
        details: [
          'create.draft.durationMinutes: must be greater than 0',
          'create.draft.name: must not be blank',
        ],
      },
    })
    await expect(
      addServiceRate(seedIds.services.pilates, {
        name: 'X',
        priceCents: -1,
        durationMinutes: 50,
        sortOrder: 0,
      }),
    ).rejects.toMatchObject({
      status: 400,
      apiError: { details: ['addRate.draft.priceCents: must be greater than or equal to 0'] },
    })
    // A rate of another service is not found.
    await expect(
      archiveServiceRate(seedIds.services.pilates, seedIds.rates.personal60),
    ).rejects.toMatchObject({ status: 404 })
    await expect(archiveService('00000000-0000-4000-8000-000000000000')).rejects.toBeInstanceOf(
      ApiRequestError,
    )
  })
})
