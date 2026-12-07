import type { ClientSummary, LessonPackage } from '@/api/types'
import { eligibleClients, enrollmentPackages, enrollmentWarning } from '../enrollment'

const NOW = new Date(2025, 2, 12, 18, 0)
const PILATES = '5e700000-0000-4000-8000-000000000002'
const PERSONAL = '5e700000-0000-4000-8000-000000000001'

function client(id: string, overrides: Partial<ClientSummary> = {}): ClientSummary {
  return {
    id,
    firstName: id,
    lastName: 'Test',
    phone: '',
    email: '',
    archived: false,
    balanceCents: 0,
    preferredPaymentMethod: 'CASH',
    ...overrides,
  }
}

function pkg(id: string, overrides: Partial<LessonPackage> = {}): LessonPackage {
  return {
    id,
    clientId: 'giulia',
    serviceId: PILATES,
    purchasedOn: '2025-02-01T10:00:00',
    priceCents: 30000,
    paid: true,
    capacity: 10,
    expiresOn: null,
    notes: '',
    paymentMethod: 'CARD',
    invoiceDate: null,
    black: false,
    kind: 'LESSONS',
    usedCredits: 0,
    remainingCredits: 10,
    bookedCredits: 0,
    ...overrides,
  }
}

const packages: LessonPackage[] = [
  // Giulia: a LESSONS package bought first, then a TIME one → TIME listed first.
  pkg('giulia-lessons', { purchasedOn: '2025-01-10T10:00:00' }),
  pkg('giulia-time', { kind: 'TIME', expiresOn: '2025-05-01T23:59:59' }),
  // Last usable day = today: still valid.
  pkg('matteo-time', { clientId: 'matteo', kind: 'TIME', expiresOn: '2025-03-12T23:59:59' }),
  // Expired yesterday.
  pkg('niccolo', { clientId: 'niccolo', kind: 'TIME', expiresOn: '2025-03-11T23:59:59' }),
  // Exhausted LESSONS package.
  pkg('andrea', { clientId: 'andrea', usedCredits: 10, remainingCredits: 0 }),
  // Other service.
  pkg('martina', { clientId: 'martina', serviceId: PERSONAL }),
  // Bought after today, but still usable for earlier lessons.
  pkg('sofia', { clientId: 'sofia', purchasedOn: '2025-03-13T09:00:00' }),
  // Archived client with a valid package.
  pkg('elena', { clientId: 'elena' }),
]

const clients = ['giulia', 'matteo', 'niccolo', 'andrea', 'martina', 'sofia', 'chiara'].map((id) =>
  client(id),
)
clients.push(client('elena', { archived: true }))

describe('enrollment eligibility', () => {
  it('lists the packages of the course service valid today, TIME first', () => {
    expect(enrollmentPackages(packages, 'giulia', PILATES, NOW).map((p) => p.id)).toEqual([
      'giulia-time',
      'giulia-lessons',
    ])
    expect(enrollmentPackages(packages, 'giulia', PERSONAL, NOW)).toEqual([])
    expect(enrollmentPackages(packages, 'giulia', null, NOW)).toEqual([])
  })

  it('offers only active clients with a compatible package valid today', () => {
    expect(
      eligibleClients({ clients, packages, serviceId: PILATES, now: NOW }).map((c) => c.id),
    ).toEqual(['giulia', 'matteo', 'sofia'])
  })

  it('never offers clients already enrolled, nor anyone for a course without service', () => {
    expect(
      eligibleClients({
        clients,
        packages,
        serviceId: PILATES,
        enrolledClientIds: ['giulia'],
        now: NOW,
      }).map((c) => c.id),
    ).toEqual(['matteo', 'sofia'])
    expect(eligibleClients({ clients, packages, serviceId: null, now: NOW })).toEqual([])
  })

  it('warns about expired, exhausted or missing packages of an enrollment', () => {
    const [, time, lastDay, expired, exhausted] = packages
    expect(enrollmentWarning(time, NOW)).toBeNull()
    expect(enrollmentWarning(lastDay, NOW)).toBeNull()
    expect(enrollmentWarning(expired, NOW)).toBe('expired')
    expect(enrollmentWarning(exhausted, NOW)).toBe('exhausted')
    expect(enrollmentWarning(undefined, NOW)).toBe('missing')
  })
})
