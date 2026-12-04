import { http, HttpResponse } from 'msw'
import type { AgendaPreferences } from '@/api/types'
import { getDb, mutateDb } from '../db'
import { API, apiError, jsonBody, latency, requireAuth, tokenClaims } from './utils'

export const agendaPreferencesHandlers = [
  http.get(`${API}/agenda/preferences`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const account = getDb().accounts.find((item) => item.id === tokenClaims(request)?.sub)
    if (!account) return apiError(404, 'Not Found', 'Account non trovato.')
    return HttpResponse.json({ showWeekends: account.agendaShowWeekends ?? false })
  }),
  http.put(`${API}/agenda/preferences`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const body = await jsonBody<AgendaPreferences>(request)
    if (typeof body.showWeekends !== 'boolean') {
      return apiError(400, 'Validation Failed', 'showWeekends is required')
    }
    const account = getDb().accounts.find((item) => item.id === tokenClaims(request)?.sub)
    if (!account) return apiError(404, 'Not Found', 'Account non trovato.')
    mutateDb(() => {
      account.agendaShowWeekends = body.showWeekends
    })
    return HttpResponse.json({ showWeekends: account.agendaShowWeekends })
  }),
]
