import { agendaGapHandlers, agendaHandlers } from './handlers/agenda'
import { authHandlers } from './handlers/auth'
import { clientHandlers } from './handlers/clients'
import { courseHandlers } from './handlers/courses'
import { expenseHandlers } from './handlers/expenses'
import { notificationHandlers } from './handlers/notifications'
import { packageGapHandlers, packageHandlers } from './handlers/packages'
import { pushHandlers } from './handlers/push'
import { serviceHandlers } from './handlers/services'

/** Endpoints the backend does not have yet (BACKEND_GAPS.md): mocked even against the real backend in dev. */
export const gapHandlers = [
  ...notificationHandlers,
  ...pushHandlers,
  ...agendaGapHandlers,
  ...packageGapHandlers,
]

/** Every mocked endpoint: the backend contract (OpenAPI snapshot) plus the gaps. */
export const handlers = [
  ...authHandlers,
  ...clientHandlers,
  ...expenseHandlers,
  ...serviceHandlers,
  ...agendaHandlers,
  ...packageHandlers,
  ...courseHandlers,
  ...gapHandlers,
]
