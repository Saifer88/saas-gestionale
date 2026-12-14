import { describe, expect, it } from 'vitest'
import type { LessonPackage, SessionDetail } from '@/api/types'
import { packageAlerts, upcomingPackageGroups } from '../packageAlerts'

function pkg(overrides: Partial<LessonPackage> = {}): LessonPackage {
  return {
    id: 'p1',
    clientId: 'anna',
    serviceId: 's1',
    purchasedOn: '2026-01-01T10:00:00',
    priceCents: 10000,
    paid: true,
    capacity: 5,
    expiresOn: null,
    notes: '',
    paymentMethod: 'CASH',
    invoiceDate: null,
    black: false,
    kind: 'LESSONS',
    usedCredits: 4,
    remainingCredits: 1,
    bookedCredits: 2,
    ...overrides,
  }
}

const session = (
  id: string,
  startDate: string,
  status: SessionDetail['status'] = 'PLANNED',
  packageId = 'p1',
): SessionDetail => ({
  id,
  startDate,
  status,
  durationMinutes: 60,
  serviceId: 's1',
  courseId: null,
  notes: '',
  invoiceDate: null,
  participants: [
    {
      id: `${id}-p`,
      sessionId: id,
      clientId: 'anna',
      packageId,
      priceCents: 0,
      paymentMethod: 'CASH',
      paid: false,
      black: false,
    },
  ],
})

describe('packageAlerts', () => {
  it('flags the open bookings beyond the remaining lessons, in date order', () => {
    const alerts = packageAlerts(
      [
        session('late', '2026-12-20T09:00:00', 'PROVISIONAL'),
        session('early', '2026-12-15T09:00:00'),
        session('done', '2026-12-10T09:00:00', 'COMPLETED'),
      ],
      [pkg()],
    )
    expect(alerts.map((a) => [a.session.id, a.reason])).toEqual([['late', 'exhausted']])
  })

  it('flags bookings after the expiry and ignores TIME packages still valid', () => {
    const alerts = packageAlerts(
      [session('after', '2026-12-20T09:00:00'), session('time', '2026-12-20T10:00:00', 'PLANNED', 't')],
      [
        pkg({ usedCredits: 0, expiresOn: '2026-12-19T23:59:59' }),
        pkg({ id: 't', kind: 'TIME', expiresOn: null }),
      ],
    )
    expect(alerts.map((a) => [a.session.id, a.reason])).toEqual([['after', 'expired']])
  })

  it('groups the upcoming alerts by package', () => {
    const alerts = packageAlerts(
      [
        session('a', '2026-12-12T09:00:00'),
        session('b', '2026-12-15T09:00:00'),
        session('c', '2026-12-16T09:00:00'),
      ],
      [pkg({ usedCredits: 5 })],
    )
    const groups = upcomingPackageGroups(alerts, '2026-12-14')
    expect(groups).toHaveLength(1)
    expect(groups[0]?.alerts.map((a) => a.session.id)).toEqual(['b', 'c'])
  })
})
