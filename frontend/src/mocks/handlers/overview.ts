/**
 * `OverviewResource`: the Panoramica payload derived from the mock database, with the rules
 * of the backend `OverviewService` (income = completed single lessons + purchased packages,
 * forecast = planned lessons without a package from the reference day on, week Monday–Sunday).
 */
import { http, HttpResponse } from 'msw'
import type { Overview, TodayAppointment } from '@/api/types'
import { addDays, parseLocalDate, startOfDayLocal, startOfWeekMonday } from '@/lib/dates'
import { getDb, type MockDb, type MockSession } from '../db'
import { wall } from '../derive'
import { API, apiError, latency, requireAuth } from './utils'

function sumWithoutPackage(db: MockDb, sessions: readonly MockSession[]): number {
  const ids = new Set(sessions.map((s) => s.id))
  return db.participants
    .filter((p) => ids.has(p.sessionId) && p.packageId === null)
    .reduce((sum, p) => sum + p.priceCents, 0)
}

function between(from: Date, to: Date) {
  const start = wall(from)
  const end = wall(to)
  return (session: MockSession) => {
    const at = wall(session.startDate)
    return at >= start && at < end
  }
}

/** `AccountService.potentialIncomeCents`: completed single lessons plus packages bought in range. */
function potentialIncome(db: MockDb, from: Date, to: Date): number {
  const completed = db.sessions.filter((s) => s.status === 'COMPLETED').filter(between(from, to))
  const start = wall(from)
  const end = wall(to)
  const purchased = db.packages
    .filter((p) => wall(p.purchasedOn) >= start && wall(p.purchasedOn) < end)
    .reduce((sum, p) => sum + p.priceCents, 0)
  return sumWithoutPackage(db, completed) + purchased
}

function appointmentsOf(db: MockDb, day: Date): TodayAppointment[] {
  return db.sessions
    .filter((s) => s.status !== 'CANCELLED')
    .filter(between(day, addDays(day, 1)))
    .sort((a, b) => wall(a.startDate) - wall(b.startDate))
    .map((session) => {
      const rows = db.participants.filter((p) => p.sessionId === session.id)
      return {
        sessionId: session.id,
        time: session.startDate.slice(11, 19),
        durationMinutes: session.durationMinutes,
        serviceId: session.serviceId,
        courseId: session.courseId,
        clientIds: rows.map((p) => p.clientId),
        totalPriceCents: rows.reduce((sum, p) => sum + p.priceCents, 0),
        status: session.status,
      }
    })
}

/** The overview of `reference` (a local day). */
export function buildOverview(db: MockDb, reference: Date): Overview {
  const day = startOfDayLocal(reference)
  const weekStart = startOfWeekMonday(day)
  const weekEnd = addDays(weekStart, 7)
  const monthStart = new Date(day.getFullYear(), day.getMonth(), 1)
  const yearStart = new Date(day.getFullYear(), 0, 1)

  const planned = db.sessions
    .filter((s) => s.status === 'PLANNED')
    .filter((s) => wall(s.startDate) >= wall(day))
  const weekSessions = db.sessions
    .filter((s) => s.status !== 'CANCELLED')
    .filter(between(weekStart, weekEnd))
  const weekIds = new Set(weekSessions.map((s) => s.id))
  const booked = new Set(
    db.participants.filter((p) => weekIds.has(p.sessionId)).map((p) => p.clientId),
  )

  const completed = new Map(
    db.sessions.filter((s) => s.status === 'COMPLETED').map((s) => [s.id, s]),
  )
  const unpaid = new Map<string, { sessions: Set<string>; total: number }>()
  for (const p of db.participants) {
    if (!completed.has(p.sessionId) || p.packageId !== null || p.paid || p.priceCents <= 0) continue
    const entry = unpaid.get(p.clientId) ?? { sessions: new Set<string>(), total: 0 }
    entry.sessions.add(p.sessionId)
    entry.total += p.priceCents
    unpaid.set(p.clientId, entry)
  }

  return {
    income: {
      weekCents: potentialIncome(db, weekStart, weekEnd),
      monthCents: potentialIncome(
        db,
        monthStart,
        new Date(day.getFullYear(), day.getMonth() + 1, 1),
      ),
      yearCents: potentialIncome(db, yearStart, new Date(day.getFullYear() + 1, 0, 1)),
      forecastCents: sumWithoutPackage(db, planned),
    },
    week: { bookedClients: booked.size, plannedLessons: weekSessions.length },
    todayAppointments: appointmentsOf(db, day),
    tomorrowAppointments: appointmentsOf(db, addDays(day, 1)),
    unpaidByClient: [...unpaid.entries()]
      .map(([clientId, { sessions, total }]) => ({
        clientId,
        sessionCount: sessions.size,
        totalCents: total,
      }))
      .sort((a, b) => b.totalCents - a.totalCents || a.clientId.localeCompare(b.clientId)),
  }
}

export const overviewHandlers = [
  http.get(`${API}/overview`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const raw = new URL(request.url).searchParams.get('reference')
    const reference = raw === null ? new Date() : parseLocalDate(raw)
    if (!reference) return apiError(400, 'Bad Request', 'Parametri non validi.')
    return HttpResponse.json(buildOverview(getDb(), reference))
  }),
]
