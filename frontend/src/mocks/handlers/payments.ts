/**
 * `PaymentResource` (the part the Panoramica uses): unpaid completed single lessons of a
 * client and the bulk "Salda" (`paid = true`, no payment record, method untouched), with the
 * rules of the backend `PaymentService`.
 */
import { http, HttpResponse } from 'msw'
import type { ClientBalance, UnpaidLesson } from '@/api/types'
import { getDb, transactDb, type MockDb } from '../db'
import { wall } from '../derive'
import { API, apiError, jsonBody, latency, notFound, requireAuth } from './utils'

function balanceOf(db: MockDb, clientId: string): ClientBalance {
  const completed = new Set(db.sessions.filter((s) => s.status === 'COMPLETED').map((s) => s.id))
  const lessons = db.participants.filter(
    (p) => p.clientId === clientId && p.packageId === null && completed.has(p.sessionId),
  )
  const packageCents = db.packages
    .filter((p) => p.clientId === clientId)
    .reduce((sum, p) => sum + p.priceCents, 0)
  const lessonCharges = lessons.reduce((sum, p) => sum + p.priceCents, 0)
  const lessonPayments = lessons.filter((p) => p.paid).reduce((sum, p) => sum + p.priceCents, 0)
  const chargesCents = lessonCharges + packageCents
  const packagePayments = db.packages
    .filter((p) => p.clientId === clientId && p.paid)
    .reduce((sum, p) => sum + p.priceCents, 0)
  const paymentsCents = lessonPayments + packagePayments
  return { clientId, chargesCents, paymentsCents, balanceCents: chargesCents - paymentsCents }
}

export const paymentHandlers = [
  http.get(`${API}/payments/clients/:clientId/unpaid`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const db = getDb()
    const clientId = String(params.clientId)
    if (!db.clients.some((c) => c.id === clientId)) return notFound(`Client ${clientId} not found`)
    const sessions = new Map(
      db.sessions.filter((s) => s.status === 'COMPLETED').map((s) => [s.id, s]),
    )
    const lessons: UnpaidLesson[] = db.participants
      .filter(
        (p) =>
          p.clientId === clientId &&
          p.packageId === null &&
          !p.paid &&
          p.priceCents !== 0 &&
          sessions.has(p.sessionId),
      )
      .map((p) => {
        const session = sessions.get(p.sessionId)
        return {
          participantId: p.id,
          sessionId: p.sessionId,
          startDate: session?.startDate ?? '',
          serviceId: session?.serviceId ?? '',
          priceCents: p.priceCents,
        }
      })
      .sort((a, b) => wall(a.startDate) - wall(b.startDate))
    return HttpResponse.json(lessons)
  }),

  http.post(`${API}/payments/clients/:clientId/settle`, async ({ request, params }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const clientId = String(params.clientId)
    const body = await jsonBody<{ participantIds: unknown }>(request)
    const ids = Array.isArray(body.participantIds)
      ? body.participantIds.filter((id): id is string => typeof id === 'string')
      : []
    if (ids.length === 0) {
      return apiError(400, 'Validation Failed', 'One or more fields are invalid', [
        'settle.request.participantIds: must not be empty',
      ])
    }
    try {
      return HttpResponse.json(
        transactDb((db) => {
          if (!db.clients.some((c) => c.id === clientId)) {
            throw new SettleError(404, `Client ${clientId} not found`)
          }
          const rows = [...new Set(ids)].map((id) => {
            const row = db.participants.find((p) => p.id === id)
            if (row?.clientId !== clientId) {
              throw new SettleError(404, `SessionParticipant ${id} not found`)
            }
            return row
          })
          const completed = new Set(
            db.sessions.filter((s) => s.status === 'COMPLETED').map((s) => s.id),
          )
          for (const row of rows) {
            if (row.packageId !== null || !completed.has(row.sessionId)) {
              throw new SettleError(
                400,
                'Si possono saldare solo le lezioni singole completate, non coperte da un pacchetto.',
              )
            }
          }
          for (const row of rows) row.paid = true
          return balanceOf(db, clientId)
        }),
      )
    } catch (error) {
      if (error instanceof SettleError) {
        return error.status === 404
          ? notFound(error.message)
          : apiError(400, 'Bad Request', error.message)
      }
      throw error
    }
  }),
]

class SettleError extends Error {
  readonly status: 400 | 404
  constructor(status: 400 | 404, message: string) {
    super(message)
    this.status = status
  }
}
