import type { LessonPackage } from '@/api/types'
import { hasIssue, packagesSummary } from '../summary'

const now = new Date(2026, 11, 16, 10, 0, 0)

function pkg(overrides: Partial<LessonPackage> = {}): LessonPackage {
  return {
    id: 'p',
    clientId: 'c',
    serviceId: 's',
    kind: 'LESSONS',
    purchasedOn: '2026-11-01T10:00:00',
    expiresOn: null,
    capacity: 10,
    usedCredits: 0,
    bookedCredits: 0,
    priceCents: 10000,
    paid: true,
    ...overrides,
  } as LessonPackage
}

describe('packagesSummary', () => {
  it('counts unpaid packages even when used up, but not overbooking as lessons left', () => {
    const summary = packagesSummary(
      [
        pkg({ id: 'spent', usedCredits: 10, paid: false }),
        pkg({ id: 'over', capacity: 3, usedCredits: 1, bookedCredits: 4 }),
        pkg({ id: 'time', kind: 'TIME', expiresOn: '2026-12-30T23:59:59' }),
        pkg({ id: 'expired', expiresOn: '2026-12-15T23:59:59', paid: false, priceCents: 5000 }),
      ],
      now,
    )
    expect(summary).toMatchObject({
      active: 2,
      lessonsLeft: 2,
      booked: 2,
      free: 0,
      issues: { ending: 1, unpaid: 2 },
      unpaidCents: 15000,
    })
    // Not bought yet: no issue, even unpaid.
    expect(hasIssue(pkg({ purchasedOn: '2026-12-20T10:00:00', paid: false }), 'unpaid', now)).toBe(
      false,
    )
  })
})
