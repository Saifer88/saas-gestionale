import { getOverview } from '@/api/overview'
import { addDays, toLocalDate } from '@/lib/dates'
import { getDb, mutateDb } from '@/mocks/db'
import { signIn } from '@/test/utils'

describe('overview handler', () => {
  beforeEach(() => {
    signIn()
  })

  it('lists today and tomorrow by time without cancelled sessions', async () => {
    const today = toLocalDate(new Date())
    const overview = await getOverview(today)
    const times = overview.todayAppointments.map((a) => a.time)
    expect([...times].sort()).toEqual(times)
    const tomorrowKey = toLocalDate(addDays(new Date(), 1))
    for (const appointment of overview.tomorrowAppointments) {
      const session = getDb().sessions.find((s) => s.id === appointment.sessionId)
      expect(session?.startDate.startsWith(tomorrowKey)).toBe(true)
    }
    const first = overview.todayAppointments.find((a) => a.status === 'PLANNED')
    if (!first) return
    mutateDb((db) => {
      const session = db.sessions.find((s) => s.id === first.sessionId)
      if (session) session.status = 'CANCELLED'
    })
    const after = await getOverview(today)
    expect(after.todayAppointments.map((a) => a.sessionId)).not.toContain(first.sessionId)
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

  it('answers 400 on a malformed reference', async () => {
    await expect(getOverview('not-a-day')).rejects.toMatchObject({ status: 400 })
  })
})
