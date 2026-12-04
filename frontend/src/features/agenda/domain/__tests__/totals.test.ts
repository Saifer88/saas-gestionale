import type { CalendarSlot, LessonPackage, SessionParticipant, SessionStatus } from '@/api/types'
import { accountingTotals, scheduledMinutes, totalsAreComplete, whitePercent } from '../totals'

const range = { start: new Date(2025, 2, 10), end: new Date(2025, 2, 17) }

let counter = 0
function participant(
  priceCents: number,
  black: boolean,
  packageId: string | null = null,
): SessionParticipant {
  counter += 1
  return {
    id: `p${String(counter)}`,
    sessionId: 's',
    clientId: `c${String(counter)}`,
    priceCents,
    packageId,
    paymentMethod: black ? 'CASH' : 'CARD',
    paid: false,
    black,
  }
}

function session(
  status: SessionStatus,
  participants: SessionParticipant[] | undefined,
  start = '2025-03-12T10:00:00',
  end = '2025-03-12T11:00:00',
): CalendarSlot {
  counter += 1
  return {
    type: 'SESSION',
    id: `s${String(counter)}`,
    start,
    end,
    allDay: false,
    status,
    serviceId: null,
    courseId: null,
    clientIds: (participants ?? []).map((p) => p.clientId),
    reason: null,
    notes: '',
    participants,
  }
}

function pkg(purchasedOn: string, priceCents: number, black: boolean): LessonPackage {
  return {
    id: `k${purchasedOn}`,
    clientId: 'c',
    serviceId: 'svc',
    purchasedOn,
    priceCents,
    paid: true,
    capacity: 10,
    expiresOn: null,
    notes: '',
    paymentMethod: 'CARD',
    invoiceDate: null,
    black,
    kind: 'LESSONS',
    usedCredits: 0,
    remainingCredits: 10,
    bookedCredits: 0,
  }
}

describe('accountingTotals (Swift, black per participant)', () => {
  it('splits direct payers by their black flag and skips package participants', () => {
    const totals = accountingTotals(
      [
        session('PLANNED', [
          participant(5000, true),
          participant(4000, false),
          participant(0, false, 'k1'),
        ]),
        session('COMPLETED', [participant(1500, false)]),
      ],
      [],
      range,
    )
    expect(totals).toEqual({ white: 5500, black: 5000, total: 10500 })
  })

  it('excludes no-show and cancelled sessions', () => {
    const totals = accountingTotals(
      [
        session('NO_SHOW', [participant(5000, true)]),
        session('CANCELLED', [participant(5000, false)]),
      ],
      [],
      range,
    )
    expect(totals.total).toBe(0)
  })

  it('adds the packages purchased in the period by their own colour', () => {
    const totals = accountingTotals(
      [session('PLANNED', [participant(5000, false)])],
      [
        pkg('2025-03-10T00:00:00', 40000, false),
        pkg('2025-03-16T23:00:00', 12000, true),
        pkg('2025-03-17T00:00:00', 99900, true),
        pkg('2025-03-09T18:00:00', 99900, false),
      ],
      range,
    )
    expect(totals).toEqual({ white: 45000, black: 12000, total: 57000 })
  })

  it('counts nothing for slots without the GAP participants', () => {
    expect(accountingTotals([session('PLANNED', undefined)], [], range).total).toBe(0)
  })
})

describe('totalsAreComplete', () => {
  it('is false when a counted session has no participants (real backend today)', () => {
    expect(totalsAreComplete([session('PLANNED', undefined)])).toBe(false)
    expect(totalsAreComplete([session('PLANNED', [])])).toBe(true)
  })

  it('ignores cancelled and no-show sessions, which never count', () => {
    expect(
      totalsAreComplete([session('CANCELLED', undefined), session('NO_SHOW', undefined)]),
    ).toBe(true)
  })
})

describe('scheduledMinutes and whitePercent', () => {
  it('sums PLANNED and COMPLETED durations only', () => {
    const minutes = scheduledMinutes([
      session('PLANNED', [], '2025-03-12T09:00:00', '2025-03-12T10:30:00'),
      session('COMPLETED', [], '2025-03-12T11:00:00', '2025-03-12T11:45:00'),
      session('PROVISIONAL', [], '2025-03-12T12:00:00', '2025-03-12T13:00:00'),
      session('NO_SHOW', [], '2025-03-12T14:00:00', '2025-03-12T15:00:00'),
    ])
    expect(minutes).toBe(135)
  })

  it('rounds the white share; 0 when the total is 0', () => {
    expect(whitePercent({ white: 1, black: 2, total: 3 })).toBe(33)
    expect(whitePercent({ white: 0, black: 0, total: 0 })).toBe(0)
  })
})
