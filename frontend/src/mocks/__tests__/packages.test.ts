import { createSession } from '@/api/agenda'
import { getClient } from '@/api/clients'
import { ApiRequestError } from '@/api/http'
import {
  deletePackage,
  getPackage,
  listPackages,
  purchasePackage,
  updatePackage,
} from '@/api/packages'
import type { LessonPackage, PackagePurchaseDraft } from '@/api/types'
import { addDays, combineDateTime, formatLocalDateTime } from '@/lib/dates'
import { wall } from '@/mocks/derive'
import { seedIds } from '@/mocks/seed'
import { signIn } from '@/test/utils'

const { clients, packages, services } = seedIds

function purchase(overrides: Partial<PackagePurchaseDraft> = {}): PackagePurchaseDraft {
  return {
    clientId: clients.beatrice,
    serviceId: services.pilates,
    purchasedOn: formatLocalDateTime(new Date()),
    priceCents: 20000,
    paid: true,
    capacity: 5,
    expiresOn: null,
    notes: '',
    paymentMethod: 'CARD',
    invoiceDate: null,
    black: false,
    kind: 'LESSONS',
    ...overrides,
  }
}

function update(pkg: LessonPackage, overrides = {}) {
  return {
    purchasedOn: pkg.purchasedOn,
    priceCents: pkg.priceCents,
    paid: pkg.paid,
    capacity: pkg.capacity,
    expiresOn: pkg.expiresOn,
    notes: pkg.notes,
    paymentMethod: pkg.paymentMethod,
    black: pkg.black,
    ...overrides,
  }
}

async function failure(promise: Promise<unknown>): Promise<ApiRequestError> {
  const error = await promise.catch((e: unknown) => e)
  expect(error).toBeInstanceOf(ApiRequestError)
  return error as ApiRequestError
}

beforeEach(() => {
  signIn()
})

describe('package handlers', () => {
  it.each(['LESSONS', 'TIME'] as const)('tracks debt and conditional payments for %s packages', async (kind) => {
    const before = await getClient(clients.beatrice)
    const pkg = await purchasePackage(purchase({
      paid: false,
      kind,
      expiresOn: kind === 'TIME' ? '2099-12-31T23:59:59' : null,
    }))
    const unpaid = await getClient(clients.beatrice)
    expect(unpaid.balanceCents).toBe(before.balanceCents + pkg.priceCents)
    expect(unpaid.unpaidLessonCount).toBe(before.unpaidLessonCount)
    expect(unpaid.history.filter((e) => e.type === 'package_payment')).toHaveLength(0)
    await updatePackage(pkg.id, update(pkg, { paid: true }))
    expect((await getPackage(pkg.id)).paid).toBe(true)
    expect((await getClient(clients.beatrice)).balanceCents).toBe(before.balanceCents)
    await updatePackage(pkg.id, update(pkg, { paid: false }))
    expect((await getClient(clients.beatrice)).balanceCents).toBe(before.balanceCents + pkg.priceCents)
  })

  it.each(['STRIPE', 'PAYPAL'] as const)('round-trips a %s payment', async (paymentMethod) => {
    const pkg = await purchasePackage(purchase({ paymentMethod }))
    expect((await getPackage(pkg.id)).paymentMethod).toBe(paymentMethod)
  })

  it('lists packages newest first with derived credits', async () => {
    const list = await listPackages()
    expect(list).toHaveLength(7)
    const purchased = list.map((pkg) => wall(pkg.purchasedOn))
    expect(purchased).toEqual([...purchased].sort((a, b) => b - a))
    const byId = new Map(list.map((pkg) => [pkg.id, pkg]))
    expect(byId.get(packages.martina)).toMatchObject({ usedCredits: 4, remainingCredits: 6 })
    expect(byId.get(packages.andrea)).toMatchObject({ usedCredits: 5, remainingCredits: 0 })
    expect(byId.get(packages.giulia)).toMatchObject({ kind: 'TIME', serviceId: services.pilates })
    expect(byId.get(packages.giulia)?.expiresOn).toMatch(/T23:59:59$/)
    // Internal seed flags never leak.
    expect(Object.keys(byId.get(packages.martina) ?? {})).not.toContain('inLegacyHistory')
  })

  it('filters by client and answers 404 for an unknown client', async () => {
    expect((await listPackages(clients.martina)).map((pkg) => pkg.id)).toEqual([packages.martina])
    const error = await failure(listPackages('00000000-0000-4000-8000-000000000000'))
    expect(error.status).toBe(404)
    expect(error.message).toBe('Client not found: 00000000-0000-4000-8000-000000000000')
  })

  it('purchases a package (201); TIME needs an expiry, capacity defaults to 10', async () => {
    const lessons = await purchasePackage(purchase())
    expect(lessons).toMatchObject({ capacity: 5, usedCredits: 0, remainingCredits: 5 })
    const noExpiry = await failure(purchasePackage(purchase({ kind: 'TIME', expiresOn: null })))
    expect(noExpiry.status).toBe(400)
    expect(noExpiry.message).toBe('Un pacchetto a tempo richiede una data di scadenza.')
    const { capacity: _capacity, ...withoutCapacity } = purchase({
      kind: 'TIME',
      expiresOn: '2099-12-31T23:59:59',
    })
    const time = await purchasePackage(withoutCapacity)
    expect(time).toMatchObject({ kind: 'TIME', capacity: 10 })
    expect(await getPackage(time.id)).toEqual(time)
  })

  it('refuses archived services and validates the draft', async () => {
    const archived = await failure(purchasePackage(purchase({ serviceId: services.postural })))
    expect(archived.status).toBe(400)
    expect(archived.message).toBe('Il servizio è archiviato.')
    const { serviceId: _serviceId, ...withoutService } = purchase()
    const invalid = await failure(purchasePackage(withoutService as PackagePurchaseDraft))
    expect(invalid.details).toEqual(['purchase.draft.serviceId: must not be null'])
  })

  it('adds the purchase and its payment to the client history, balance unchanged', async () => {
    const before = await getClient(clients.beatrice)
    await purchasePackage(purchase())
    const after = await getClient(clients.beatrice)
    expect(after.balanceCents).toBe(before.balanceCents)
    expect(after.history.map((e) => [e.type, e.amountCents])).toEqual([
      ['package_payment', -20000],
      ['package', 20000],
    ])
  })

  it('updates debt when toggling a legacy seed package already represented in history', async () => {
    const pkg = await getPackage(packages.martina)
    const before = await getClient(pkg.clientId)
    await updatePackage(pkg.id, update(pkg, { paid: false }))
    expect((await getClient(pkg.clientId)).balanceCents).toBe(before.balanceCents + pkg.priceCents)
    await updatePackage(pkg.id, update(pkg, { paid: true }))
    expect((await getClient(pkg.clientId)).balanceCents).toBe(before.balanceCents)
  })

  it('edits a package (GAP) but not below the used lessons', async () => {
    const martina = await getPackage(packages.martina)
    const below = await failure(updatePackage(martina.id, update(martina, { capacity: 3 })))
    expect(below.status).toBe(400)
    expect(below.message).toBe(
      'Il numero di lezioni non può essere inferiore a quelle già utilizzate.',
    )
    const edited = await updatePackage(
      martina.id,
      update(martina, { capacity: 4, priceCents: 38000, notes: 'Sconto fedeltà' }),
    )
    expect(edited).toMatchObject({
      capacity: 4,
      priceCents: 38000,
      notes: 'Sconto fedeltà',
      remainingCredits: 0,
      clientId: clients.martina,
      serviceId: services.personal,
    })
  })

  it('deletes only packages without uses and without references (GAP, 409 rules)', async () => {
    const used = await failure(deletePackage(packages.martina))
    expect(used.status).toBe(409)
    expect(used.message).toBe('Non eliminabile: ha lezioni già utilizzate.')

    const booked = await purchasePackage(purchase())
    await createSession({
      startDate: combineDateTime(addDays(new Date(), 20), '08:00') ?? '',
      durationMinutes: 50,
      serviceId: services.pilates,
      courseId: null,
      notes: '',
      status: 'PLANNED',
      invoiceDate: null,
      participants: [
        {
          clientId: clients.beatrice,
          priceCents: 0,
          packageId: booked.id,
          paymentMethod: null,
          paid: false,
          black: false,
        },
      ],
    })
    const inUse = await failure(deletePackage(booked.id))
    expect(inUse.status).toBe(409)
    expect(inUse.message).toBe('Il pacchetto è in uso in appuntamenti o corsi.')

    const free = await purchasePackage(purchase())
    await expect(deletePackage(free.id)).resolves.toBeUndefined()
    expect((await failure(getPackage(free.id))).status).toBe(404)
  })
})
