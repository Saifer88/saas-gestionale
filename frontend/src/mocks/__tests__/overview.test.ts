import { getOverview } from '@/api/overview'
import { listUnpaidLessons, settleLessons } from '@/api/payments'
import { toLocalDate } from '@/lib/dates'
import { getDb, type MockDb } from '@/mocks/db'
import { buildOverview } from '@/mocks/handlers/overview'
import { receiptExpenses } from '@/mocks/receiptExpenses'
import { signIn } from '@/test/utils'

const A = 'client-a'
const B = 'client-b'

function participant(
  id: string,
  sessionId: string,
  clientId: string,
  priceCents: number,
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    sessionId,
    clientId,
    priceCents,
    packageId: null,
    paymentMethod: 'CASH',
    paid: false,
    black: false,
    ...extra,
  }
}

function session(id: string, startDate: string, durationMinutes: number, status: string) {
  return { id, startDate, durationMinutes, status, serviceId: null, courseId: null }
}

/** A small hand-computed database (see the expected figures below). */
function scenario(): MockDb {
  return {
    clients: [
      { id: A, firstName: 'Anna', lastName: 'Rossi' },
      { id: B, firstName: 'Bruno', lastName: 'Bianchi' },
    ],
    sessions: [
      session('s1', '2026-05-12T10:00:00', 60, 'COMPLETED'),
      session('s2', '2026-05-13T10:00:00', 60, 'COMPLETED'),
      session('s3', '2026-05-20T10:00:00', 60, 'PLANNED'),
      session('s4', '2026-04-10T10:00:00', 30, 'COMPLETED'),
    ],
    participants: [
      participant('p1', 's1', A, 5000),
      participant('p2', 's2', B, 4000, { black: true, paid: true }),
      participant('p3', 's3', A, 6000, { paid: true }),
      participant('p4', 's4', B, 3000, { packageId: 'pk1' }),
    ],
    packages: [
      {
        id: 'pk1',
        kind: 'LESSONS',
        clientId: B,
        purchasedOn: '2026-05-02T09:00:00',
        priceCents: 30_000,
        paid: true,
        capacity: 10,
        black: false,
      },
    ],
    expenses: [
      expense('e1', '2026-05-03T00:00:00', 1000, 'ONE_TIME', false),
      expense('e2', '2026-03-10T00:00:00', 2000, 'RECURRING', false),
      expense('e3', '2026-05-05T00:00:00', 500, 'ONE_TIME', true),
    ],
  } as unknown as MockDb
}

function expense(
  id: string,
  date: string,
  amountCents: number,
  kind: 'ONE_TIME' | 'RECURRING',
  personal: boolean,
  taxPayment = false,
) {
  return {
    id,
    name: id,
    date,
    amountCents,
    kind,
    personal,
    taxPayment,
    sourceKey: '',
    endDate: null,
  }
}

describe('buildOverview (hand-computed scenario)', () => {
  const overview = buildOverview(scenario(), new Date(2026, 4, 15))

  it('reconciles one legacy snapshot, charges each paid electronic receipt, and removes stale fees', () => {
    const db = scenario()
    const pkg = db.packages[0]!
    pkg.paymentMethod = 'CARD'
    db.expenses.push({ ...db.expenses[0]!, id: 'legacy', sourceKey: 'EXPENSE:FEE:PACKAGE:PK1' })
    const lesson = db.participants[0]!
    lesson.paymentMethod = 'STRIPE'
    const fees = () => receiptExpenses(db).filter((e) => e.sourceKey.startsWith('expense:fee:'))
    expect(fees()).toMatchObject([{ id: 'legacy', amountCents: 430 }])
    lesson.paid = true
    expect(fees().map((e) => e.amountCents)).toEqual([430, 100])
    const after = buildOverview(db, new Date(2026, 4, 15))
    expect(after.expenses.monthCents).toBe(3530)
    expect(after.netProfit.month.netCents).toBe(overview.netProfit.month.netCents - 530)
    pkg.paid = false
    lesson.paymentMethod = 'TRANSFER'
    expect(fees()).toEqual([])
  })

  it('subtracts recorded tax payments from personal balance, not business net', () => {
    const db = scenario()
    const before = buildOverview(db, new Date(2026, 4, 15))
    db.expenses.push(expense('tax', '2026-05-09T12:00:00', 1_100, 'ONE_TIME', false, true))
    const after = buildOverview(db, new Date(2026, 4, 15))

    expect(after.expenses.monthCents).toBe(before.expenses.monthCents)
    expect(after.netProfit.month.netCents).toBe(before.netProfit.month.netCents)
    expect(after.personal.month.taxPaymentsCents).toBe(1_100)
    expect(after.personal.month.balanceCents).toBe(before.personal.month.balanceCents - 1_100)
  })

  it('includes unpaid packages in receivables without changing potential income or lesson counts', () => {
    const db = scenario()
    const pkg = db.packages[0]
    if (!pkg) throw new Error('Missing package fixture')
    pkg.paid = false
    const unpaid = buildOverview(db, new Date(2026, 4, 15))
    expect(unpaid.unpaidByClient).toEqual([
      {
        clientId: B,
        clientName: 'Bruno Bianchi',
        sessionCount: 0,
        lessonCents: 0,
        packageCount: 1,
        packageCents: 30_000,
        totalCents: 30_000,
      },
      {
        clientId: A,
        clientName: 'Anna Rossi',
        sessionCount: 1,
        lessonCents: 5000,
        packageCount: 0,
        packageCents: 0,
        totalCents: 5000,
      },
    ])
    expect(unpaid.income).toEqual(overview.income)
    pkg.paid = true
    expect(buildOverview(db, new Date(2026, 4, 15)).unpaidByClient).toEqual(overview.unpaidByClient)
  })

  it('has the Monday-based periods of the anchor', () => {
    expect(overview.period).toEqual({
      anchor: '2026-05-15',
      weekStart: '2026-05-11',
      monthStart: '2026-05-01',
      yearStart: '2026-01-01',
    })
  })

  it('income: completed single lessons + packages, forecast from the reference day', () => {
    expect(overview.income).toEqual({
      weekCents: 9000,
      monthCents: 39_000,
      yearCents: 39_000,
      forecastCents: 6000,
    })
  })

  it('expenses: recurring monthly, year capped at the month end, future to 31 Dec', () => {
    expect(overview.expenses).toEqual({
      weekCents: 0,
      monthCents: 3000,
      yearCents: 7000,
      futureCents: 14_000,
    })
  })

  it('net profit of the month: black + white − rivalsa − INPS − tax − expenses', () => {
    expect(overview.netProfit.month).toEqual({
      blackCents: 4000,
      whiteCents: 35_000,
      rivalsaCents: 1400,
      inpsCents: 6832,
      taxCents: 969,
      expensesCents: 3000,
      netCents: 26_799,
    })
  })

  it('cash flow includes prepaid planned lessons but excludes unpaid completed lessons', () => {
    expect(overview.personal.month).toEqual({
      personalExpensesCents: 500,
      taxPaymentsCents: 0,
      balanceCents: 36_500,
      paidIncomeCents: 40_000,
      receivableCents: 5000,
    })
  })

  it('best clients: planned + completed single lessons and packages, largest first', () => {
    expect(overview.bestClients.month).toEqual([
      { clientId: B, totalCents: 34_000 },
      { clientId: A, totalCents: 11_000 },
    ])
  })

  it('net hourly: a package lesson is worth price / capacity', () => {
    // (5000 + 4000 + 3000) cents over 150 minutes = 4800 cents/hour
    expect(overview.netHourlyCents).toBe(4800)
  })

  it('projects annual net over inclusive calendar days since the first non-cancelled session', () => {
    const db = scenario()
    db.sessions = [
      session('cancelled', '2024-01-01T10:00:00', 60, 'CANCELLED'),
      session('first', '2024-02-28T10:00:00', 60, 'COMPLETED'),
      session('next-year', '2025-01-03T10:00:00', 60, 'COMPLETED'),
    ] as MockDb['sessions']
    db.participants = [
      participant('first-p', 'first', A, 30000, { black: true }),
      participant('next-p', 'next-year', A, 6000, { black: true }),
    ] as MockDb['participants']
    db.packages = []
    db.expenses = []

    expect(buildOverview(db, new Date(2024, 2, 1)).netMonthlyAverageCents).toBe(304400)
    expect(
      buildOverview(db, new Date(2025, 0, 3), new Date(2024, 11, 1)).netMonthlyAverageCents,
    ).toBe(2965)
    expect(buildOverview(db, new Date(2025, 0, 3)).netMonthlyAverageCents).toBe(60880)
    expect(buildOverview(db, new Date(2024, 1, 27)).netMonthlyAverageCents).toBeNull()
    expect(
      buildOverview(db, new Date(2024, 2, 1), new Date(2025, 0, 1)).netMonthlyAverageCents,
    ).toBeNull()
  })

  it('uses the same elapsed year for annual net and monthly average regardless of the month', () => {
    const db = scenario()
    db.sessions = [
      session('first', '2025-01-10T10:00:00', 60, 'COMPLETED'),
      session('future', '2025-03-16T10:00:00', 60, 'COMPLETED'),
    ] as MockDb['sessions']
    db.participants = [
      participant('first-p', 'first', A, 10000, { black: true }),
      participant('future-p', 'future', A, 20000, { black: true }),
    ] as MockDb['participants']
    db.packages = []
    db.expenses = [
      expense('today', '2025-03-15T23:59:00', 1000, 'ONE_TIME', false),
      expense('future', '2025-03-16T00:00:00', 3000, 'ONE_TIME', false),
    ] as MockDb['expenses']
    for (const month of [0, 11]) {
      const result = buildOverview(db, new Date(2025, 2, 15), new Date(2025, month, 1))
      expect(result.netProfit.year.netCents).toBe(9000)
      expect(result.netProfit.year.expensesCents).toBe(1000)
      expect(result.netMonthlyAverageCents).toBe(4215)
    }
    expect(
      buildOverview(db, new Date(2026, 0, 1), new Date(2025, 0, 1)).netProfit.year.netCents,
    ).toBe(26000)
    const future = buildOverview(db, new Date(2025, 2, 15), new Date(2026, 0, 1))
    expect(future.netProfit.year.netCents).toBe(0)
    expect(future.netMonthlyAverageCents).toBeNull()
  })

  it('assigns no per-lesson value to a time package even with a stored capacity', () => {
    const db = scenario()
    const pkg = db.packages[0]
    if (!pkg) throw new Error('Missing package fixture')
    pkg.kind = 'TIME'
    expect(buildOverview(db, new Date(2026, 4, 15)).netHourlyCents).toBe(4500)
  })

  it('unpaid: completed single lessons not paid, per client', () => {
    expect(overview.unpaidByClient).toEqual([
      {
        clientId: A,
        clientName: 'Anna Rossi',
        sessionCount: 1,
        lessonCents: 5000,
        packageCount: 0,
        packageCents: 0,
        totalCents: 5000,
      },
    ])
  })

  it('conversions: fixed rows with the Swift golden values', () => {
    expect(overview.conversions.rows[0]).toEqual({
      grossCents: 60_000,
      cashCents: 60_000,
      whiteCents: 44_226,
      cardCents: 43_376,
      stripeCents: 43_301,
    })
    expect(overview.conversions.rows).toHaveLength(4)
  })

  it('anchor moves the period, the reference keeps forecast and unpaid', () => {
    const april = buildOverview(scenario(), new Date(2026, 4, 15), new Date(2026, 3, 20))
    expect(april.period.monthStart).toBe('2026-04-01')
    expect(april.income.monthCents).toBe(0)
    expect(april.expenses.monthCents).toBe(2000)
    expect(april.income.forecastCents).toBe(6000)
    expect(april.unpaidByClient).toHaveLength(1)
  })

  it('net hourly is null without hours', () => {
    const empty = scenario()
    empty.sessions = []
    expect(buildOverview(empty, new Date(2026, 4, 15)).netHourlyCents).toBeNull()
  })
})

describe('overview and payments handlers', () => {
  beforeEach(() => {
    signIn()
  })

  it('groups completed unpaid single lessons per client, largest first', async () => {
    const overview = await getOverview(toLocalDate(new Date()))
    const totals = overview.unpaidByClient.map((u) => u.totalCents)
    expect([...totals].sort((a, b) => b - a)).toEqual(totals)
    for (const row of overview.unpaidByClient) {
      expect(row.sessionCount).toBeGreaterThan(0)
      expect(row.totalCents).toBeGreaterThan(0)
    }
  })

  it('answers 400 on a malformed reference or anchor', async () => {
    await expect(getOverview('not-a-day')).rejects.toMatchObject({ status: 400 })
    await expect(getOverview('2026-05-15', 'nope')).rejects.toMatchObject({ status: 400 })
  })

  it('settles every unpaid lesson of a client and refreshes the figures', async () => {
    const today = toLocalDate(new Date())
    const before = await getOverview(today)
    const row = before.unpaidByClient[0]
    if (!row) throw new Error('the seed has no unpaid lesson')
    const lessons = await listUnpaidLessons(row.clientId)
    expect(lessons).toHaveLength(row.sessionCount)
    expect(lessons.reduce((sum, l) => sum + l.priceCents, 0)).toBe(row.totalCents)

    const balance = await settleLessons(
      row.clientId,
      lessons.map((l) => l.participantId),
    )
    expect(balance.clientId).toBe(row.clientId)
    expect(await listUnpaidLessons(row.clientId)).toEqual([])
    const after = await getOverview(today)
    expect(after.unpaidByClient.map((u) => u.clientId)).not.toContain(row.clientId)
    // Idempotent: settling already paid rows is accepted.
    await settleLessons(
      row.clientId,
      lessons.map((l) => l.participantId),
    )
  })

  it('refuses unknown rows (404), other clients rows (404) and package lessons (400)', async () => {
    const db = getDb()
    const client = db.clients[0]
    const other = db.clients[1]
    if (!client || !other) throw new Error('seed clients')
    await expect(settleLessons(client.id, [])).rejects.toMatchObject({ status: 400 })
    await expect(settleLessons(client.id, ['missing'])).rejects.toMatchObject({ status: 404 })
    const foreign = db.participants.find((p) => p.clientId === other.id)
    if (foreign) {
      await expect(settleLessons(client.id, [foreign.id])).rejects.toMatchObject({ status: 404 })
    }
    const covered = db.participants.find((p) => p.packageId !== null)
    if (covered) {
      await expect(settleLessons(covered.clientId, [covered.id])).rejects.toMatchObject({
        status: 400,
      })
    }
  })
})
