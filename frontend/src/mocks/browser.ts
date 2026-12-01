/**
 * In-page mock resolution (no mock service worker: the PWA service worker is the only one).
 * `src/api/http.ts` hands every request here first; `undefined` means "not mocked" and the
 * request goes to the network.
 */
import { getResponse } from 'msw'
import { gapHandlers, handlers } from './index'

export function handleMockRequest(request: Request): Promise<Response | undefined> {
  return getResponse(handlers, request)
}

export function handleGapRequest(request: Request): Promise<Response | undefined> {
  return getResponse(gapHandlers, request)
}

export { resetMockDb } from './db'
