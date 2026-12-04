import { adminHandlers } from './handlers/admin'
import { agendaHandlers, agendaSessionListHandlers } from './handlers/agenda'
import { agendaPreferencesHandlers } from './handlers/agendaPreferences'
import { authHandlers } from './handlers/auth'
import { clientHandlers } from './handlers/clients'
import { courseHandlers } from './handlers/courses'
import { expenseHandlers } from './handlers/expenses'
import { notificationHandlers } from './handlers/notifications'
import { overviewHandlers } from './handlers/overview'
import { packageEditHandlers, packageHandlers } from './handlers/packages'
import { paymentHandlers } from './handlers/payments'
import { pushHandlers } from './handlers/push'
import { serviceHandlers } from './handlers/services'

/** Every mocked endpoint (`./dev.sh --mock`, tests, e2e): the backend contract (OpenAPI snapshot). */
export const handlers = [
  ...authHandlers,
  ...adminHandlers,
  ...clientHandlers,
  ...expenseHandlers,
  ...serviceHandlers,
  ...agendaPreferencesHandlers,
  ...agendaHandlers,
  ...agendaSessionListHandlers,
  ...packageHandlers,
  ...packageEditHandlers,
  ...courseHandlers,
  ...notificationHandlers,
  ...pushHandlers,
  ...overviewHandlers,
  ...paymentHandlers,
]

/**
 * Endpoints the backend does not have yet (BACKEND_GAPS.md): mocked even against the real
 * backend in `npm run dev:backend`. Empty today: every endpoint the frontend uses exists.
 */
export const gapHandlers: typeof handlers = []
