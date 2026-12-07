import type { LessonPackage } from '@/api/types'
import { formatCents } from '@/lib/money'
import {
  compatiblePackages,
  isAvailable,
  isExhausted,
  isExpiredAt,
  packageLabel,
  remaining,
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
