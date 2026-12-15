import type { LessonPackage } from '@/api/types'
import { formatCents } from '@/lib/money'
import {
  allocateLessons,
  creditState,
  compatiblePackages,
  isAvailable,
  isExhausted,
  isExpiredAt,
  lessonIndex,
  lessonSlots,
  lessonUsageSummary,
  packageLabel,
  remaining,
  renewablePackage,
  renewalDraft,
  usablePackageServiceIds,
} from '../status'

const format = (cents: number) => formatCents(cents)
const CLIENT = 'c1e00000-0000-4000-8000-000000000001'
const OTHER_CLIENT = 'c1e00000-0000-4000-8000-000000000002'
const PERSONAL = '5e700000-0000-4000-8000-000000000001'
const PILATES = '5e700000-0000-4000-8000-000000000002'

function pkg(overrides: Partial<LessonPackage> = {}): LessonPackage {
  return {
    id: 'p-1',
    clientId: CLIENT,
    serviceId: PERSONAL,
    purchasedOn: '2025-03-01T10:00:00',
    priceCents: 40000,
    paid: true,
    capacity: 10,
    expiresOn: null,
    notes: '',
    paymentMethod: 'CARD',
    invoiceDate: null,
    black: false,
    kind: 'LESSONS',
    usedCredits: 4,
    remainingCredits: 6,
    bookedCredits: 0,
    ...overrides,
  }
}

describe('isExpiredAt', () => {
  const lastDay = pkg({ expiresOn: '2025-03-12T23:59:59' })

  it('keeps the last usable day included (expiresOn < at)', () => {
    expect(isExpiredAt(lastDay, '2025-03-12T20:00:00')).toBe(false)
    expect(isExpiredAt(lastDay, '2025-03-12')).toBe(false)
    expect(isExpiredAt(lastDay, '2025-03-13T07:00:00')).toBe(true)
    expect(isExpiredAt(lastDay, new Date(2025, 2, 13))).toBe(true)
  })

  it('never expires without a date', () => {
    expect(isExpiredAt(pkg(), '2099-01-01T00:00:00')).toBe(false)
  })
})

describe('credits', () => {
  it('hides a service after its last usable package is spent, but not while other credits remain', () => {
    const at = new Date(2025, 2, 12, 12)
    const unavailable = [
      pkg({ capacity: 1, usedCredits: 1 }),
      pkg({ purchasedOn: '2025-03-13T10:00:00', usedCredits: 10 }),
      pkg({ kind: 'TIME', expiresOn: '2025-03-11T23:59:59' }),
      pkg({ serviceId: PILATES }),
    ]
    expect(usablePackageServiceIds(unavailable, at)).toEqual(new Set([PILATES]))
    expect(usablePackageServiceIds([...unavailable, pkg({ usedCredits: 9 })], at)).toEqual(
      new Set([PERSONAL, PILATES]),
    )
  })
  it('counts residual lessons for LESSONS only', () => {
    expect(remaining(pkg())).toBe(6)
    expect(remaining(pkg({ usedCredits: 12 }))).toBe(-2)
    expect(remaining(pkg({ kind: 'TIME' }))).toBeNull()
  })

  it('is exhausted at zero residual lessons, never for TIME packages', () => {
    expect(isExhausted(pkg({ usedCredits: 10 }))).toBe(true)
    expect(isExhausted(pkg({ usedCredits: 9 }))).toBe(false)
    expect(isExhausted(pkg({ kind: 'TIME', usedCredits: 50 }))).toBe(false)
  })

  it('is available when neither expired nor exhausted', () => {
    const at = new Date(2025, 2, 12, 10)
    expect(isAvailable(pkg(), at)).toBe(true)
    expect(isAvailable(pkg({ usedCredits: 10 }), at)).toBe(false)
    expect(isAvailable(pkg({ expiresOn: '2025-03-11T23:59:59' }), at)).toBe(false)
  })
})

describe('compatiblePackages', () => {
  const at = '2025-03-12T10:00:00'
  const packages = [
    pkg({ id: 'ok-new', purchasedOn: '2025-03-05T09:00:00' }),
    pkg({ id: 'ok-old', purchasedOn: '2025-02-01T09:00:00' }),
    pkg({ id: 'same-day', purchasedOn: '2025-03-12T18:00:00' }),
    pkg({ id: 'future', purchasedOn: '2025-03-13T09:00:00' }),
    pkg({ id: 'other-service', serviceId: PILATES }),
    pkg({ id: 'other-client', clientId: OTHER_CLIENT }),
    pkg({ id: 'expired', expiresOn: '2025-03-11T23:59:59' }),
    pkg({ id: 'last-day', expiresOn: '2025-03-12T23:59:59' }),
    pkg({ id: 'exhausted', usedCredits: 10, remainingCredits: 0 }),
    pkg({ id: 'time', kind: 'TIME', usedCredits: 30 }),
  ]

  it('allows purchases after the session while enforcing client, service, expiry and credits', () => {
    const ids = compatiblePackages({ packages, clientId: CLIENT, serviceId: PERSONAL, at }).map(
      (p) => p.id,
    )
    // Oldest purchase first (Swift).
    expect(ids).toEqual(['ok-old', 'last-day', 'time', 'ok-new', 'same-day', 'future'])
  })

  it('exposes an imported service whose usable package is purchased after the session date', () => {
    expect(usablePackageServiceIds([pkg({ purchasedOn: '2025-03-13T10:00:00' })], new Date(2025, 2, 12)))
      .toEqual(new Set([PERSONAL]))
  })

  it('offers nothing without a client or a session service', () => {
    expect(compatiblePackages({ packages, clientId: null, serviceId: PERSONAL, at })).toEqual([])
    expect(compatiblePackages({ packages, clientId: CLIENT, serviceId: null, at })).toEqual([])
  })

  it('keeps the selected package listed (edit)', () => {
    const ids = compatiblePackages({
      packages,
      clientId: CLIENT,
      serviceId: PERSONAL,
      at,
      selectedId: 'exhausted',
    }).map((p) => p.id)
    expect(ids).toContain('exhausted')
    expect(ids).not.toContain('expired')
  })
})

describe('packageLabel', () => {
  it('separates remaining lessons from payment, including unpaid packages and time passes', () => {
    // Intl puts a no-break space before "€".
    const plain = (text: string) => text.replace(/\s/gu, ' ')
    expect(plain(packageLabel(pkg(), format))).toBe('6 lezioni rimaste su 10 · 400,00 € · Pacchetto pagato')
    expect(plain(packageLabel(pkg({ usedCredits: 9, paid: false }), format))).toBe(
      '1 lezione rimasta su 10 · 400,00 € · Pacchetto da pagare',
    )
    expect(packageLabel(pkg({ kind: 'TIME', expiresOn: '2025-03-12T23:59:59' }), format)).toBe(
      'A tempo · fino al 12 marzo 2025 · Pacchetto pagato',
    )
    expect(packageLabel(pkg({ kind: 'TIME' }), format)).toBe('A tempo · senza scadenza · Pacchetto pagato')
  })
})

describe('renewablePackage', () => {
  const at = '2025-04-01T09:00:00'
  const input = (packages: LessonPackage[], ownBookings: string[] = []) => ({
    packages,
    clientId: CLIENT,
    serviceId: PERSONAL,
    at,
    ownBookings,
  })

  it('offers the latest package once completed plus booked lessons reach the capacity', () => {
    const old = pkg({ id: 'old', purchasedOn: '2024-01-01T10:00:00', usedCredits: 10 })
    const latest = pkg({ id: 'latest', usedCredits: 6, bookedCredits: 4 })
    expect(renewablePackage(input([old, latest]))?.id).toBe('latest')
  })

  it('offers nothing while a lesson is still free or a TIME package is valid', () => {
    expect(renewablePackage(input([pkg({ usedCredits: 6, bookedCredits: 3 })]))).toBeNull()
    expect(
      renewablePackage(
        input([pkg({ usedCredits: 10 }), pkg({ id: 'time', kind: 'TIME', expiresOn: null })]),
      ),
    ).toBeNull()
  })

  it('does not count the bookings of the session being edited', () => {
    expect(
      renewablePackage(input([pkg({ id: 'p-1', usedCredits: 6, bookedCredits: 4 })], ['p-1'])),
    ).toBeNull()
  })

  it('needs a client and ignores other clients and services', () => {
    const full = pkg({ usedCredits: 10 })
    expect(renewablePackage({ ...input([full]), clientId: null })).toBeNull()
    expect(renewablePackage({ ...input([full]), serviceId: null })).toBeNull()
    expect(renewablePackage({ ...input([full]), serviceId: PILATES })).toBeNull()
    expect(renewablePackage({ ...input([full]), clientId: OTHER_CLIENT })).toBeNull()
    expect(renewablePackage({ ...input([full]), serviceId: undefined })?.id).toBe('p-1')
  })
})

describe('renewalDraft', () => {
  it('copies the package as unpaid, bought now, keeping the expiry length', () => {
    const draft = renewalDraft(
      pkg({
        paid: true,
        black: true,
        notes: 'vecchie note',
        purchasedOn: '2025-03-01T10:00:00',
        expiresOn: '2025-03-31T23:59:59',
      }),
      new Date(2025, 4, 10, 8, 30),
    )
    expect(draft).toEqual({
      clientId: CLIENT,
      serviceId: PERSONAL,
      kind: 'LESSONS',
      capacity: 10,
      purchasedOn: '2025-05-10T08:30:00',
      priceCents: 40000,
      paid: false,
      expiresOn: '2025-06-09T23:59:59',
      notes: '',
      paymentMethod: 'CARD',
      invoiceDate: null,
      black: true,
    })
  })
})

describe('allocateLessons', () => {
  const starts = ['2025-04-01T09:00:00', '2025-04-02T09:00:00', '2025-04-03T09:00:00']

  it('fills the free lessons first, then the renewals, leaving the rest uncovered', () => {
    const old = pkg({ id: 'old', capacity: 10, usedCredits: 8, bookedCredits: 1 })
    expect(allocateLessons(starts, [old])).toEqual(['old', null, null])
    const renewal = pkg({ id: 'new', capacity: 1, usedCredits: 0, bookedCredits: 0 })
    expect(allocateLessons(starts, [old, renewal])).toEqual(['old', 'new', null])
  })

  it('skips a package expired at the lesson start', () => {
    const old = pkg({ id: 'old', usedCredits: 0, expiresOn: '2025-04-01T23:59:59' })
    expect(allocateLessons(starts, [old])).toEqual(['old', null, null])
  })
})

describe('creditState', () => {
  it('separates last lessons, all booked and completed', () => {
    expect(creditState(pkg({ capacity: 10, usedCredits: 4, bookedCredits: 1 }))).toBe('ok')
    expect(creditState(pkg({ capacity: 10, usedCredits: 9, bookedCredits: 0 }))).toBe('low')
    expect(creditState(pkg({ capacity: 10, usedCredits: 8, bookedCredits: 2 }))).toBe('booked')
    expect(creditState(pkg({ capacity: 10, usedCredits: 10, bookedCredits: 1 }))).toBe('done')
    expect(creditState(pkg({ kind: 'TIME' }))).toBeNull()
  })
})

describe('lessonSlots', () => {
  it('orders done, booked, free and marks lessons beyond the capacity', () => {
    expect(lessonSlots(pkg({ capacity: 5, usedCredits: 2, bookedCredits: 1 }))).toEqual([
      'done', 'done', 'booked', 'free', 'free',
    ])
    expect(lessonSlots(pkg({ capacity: 3, usedCredits: 2, bookedCredits: 2 }))).toEqual([
      'done', 'done', 'booked', 'over',
    ])
    expect(lessonSlots(pkg({ kind: 'TIME' }))).toBeNull()
    expect(lessonUsageSummary(pkg({ capacity: 3, usedCredits: 2, bookedCredits: 2 }))).toBe(
      '2 completate · 1 prenotata · 1 oltre il pacchetto',
    )
  })
})

describe('lessonIndex', () => {
  const session = (id: string, startDate: string, status: string, packageId = 'p-1') =>
    ({ id, startDate, status, participants: [{ packageId }] }) as never

  it('counts completed lessons first, then booked ones, each by start', () => {
    const sessions = [
      session('booked-late', '2025-03-20T10:00:00', 'PLANNED'),
      session('done-late', '2025-03-10T10:00:00', 'COMPLETED'),
      session('booked-early', '2025-03-15T10:00:00', 'PROVISIONAL'),
      session('done-early', '2025-03-05T10:00:00', 'COMPLETED'),
      session('missed', '2025-03-12T10:00:00', 'NO_SHOW'),
      session('other', '2025-03-01T10:00:00', 'COMPLETED', 'p-2'),
    ]
    expect(lessonIndex(sessions, 'p-1', 'done-early')).toBe(0)
    expect(lessonIndex(sessions, 'p-1', 'done-late')).toBe(1)
    expect(lessonIndex(sessions, 'p-1', 'booked-early')).toBe(2)
    expect(lessonIndex(sessions, 'p-1', 'booked-late')).toBe(3)
    expect(lessonIndex(sessions, 'p-1', 'missed')).toBeNull()
    expect(lessonIndex(sessions, 'p-1', 'other')).toBeNull()
  })
})

