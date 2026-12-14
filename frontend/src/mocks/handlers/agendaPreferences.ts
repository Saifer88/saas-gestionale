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
    return HttpResponse.json({
      showWeekends: account.agendaShowWeekends ?? false,
      whatsappReminders: account.whatsappReminders ?? true,
      doubleBookingAlert: account.doubleBookingAlert ?? true,
      packageAlert: account.packageAlert ?? true,
    })
  }),
  http.put(`${API}/agenda/preferences`, async ({ request }) => {
    await latency()
    const unauthorized = requireAuth(request)
    if (unauthorized) return unauthorized
    const body = await jsonBody<Partial<AgendaPreferences>>(request)
    if (typeof body.showWeekends !== 'boolean') {
      return apiError(400, 'Validation Failed', 'showWeekends is required')
    }
    const account = getDb().accounts.find((item) => item.id === tokenClaims(request)?.sub)
    if (!account) return apiError(404, 'Not Found', 'Account non trovato.')
    const showWeekends = body.showWeekends
    mutateDb(() => {
      account.agendaShowWeekends = showWeekends
      if (typeof body.whatsappReminders === 'boolean') {
        account.whatsappReminders = body.whatsappReminders
      }
      if (typeof body.doubleBookingAlert === 'boolean') {
        account.doubleBookingAlert = body.doubleBookingAlert
      }
      if (typeof body.packageAlert === 'boolean') {
        account.packageAlert = body.packageAlert
      }
    })
    return HttpResponse.json({
      showWeekends: account.agendaShowWeekends,
      whatsappReminders: account.whatsappReminders ?? true,
      doubleBookingAlert: account.doubleBookingAlert ?? true,
      packageAlert: account.packageAlert ?? true,
    })
  }),
]
