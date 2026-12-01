import { setupServer } from 'msw/node'
import { handlers } from './index'

/** MSW server for Vitest (same handlers as the in-page mocks). */
export const server = setupServer(...handlers)
