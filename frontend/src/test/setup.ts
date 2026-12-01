import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import '@/i18n'
import { resetMockDb } from '@/mocks/db'
import { server } from '@/mocks/node'

const noop = () => undefined

/** jsdom lacks matchMedia: `matches` comes from `window.__mediaMatches` (default: none). */
declare global {
  var __mediaMatches: ((query: string) => boolean) | undefined
}

function define(target: object, key: string, value: unknown) {
  if (!(key in target))
    Object.defineProperty(target, key, { configurable: true, writable: true, value })
}

/**
 * Vitest's jsdom environment swaps in jsdom's AbortController, which Node's (undici) Request
 * rejects ("Expected signal to be an instance of AbortSignal"). React Router and TanStack Query
 * pass such signals: drop them in tests (nothing here relies on aborting).
 */
const NodeRequest = globalThis.Request
globalThis.Request = class TestRequest extends NodeRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    if (init?.signal) {
      const { signal: _signal, ...rest } = init
      super(input, rest)
    } else {
      super(input, init)
    }
  }
}

Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  writable: true,
  value: (query: string) => ({
    get matches() {
      return globalThis.__mediaMatches?.(query) ?? false
    },
    media: query,
    onchange: null,
    addEventListener: noop,
    removeEventListener: noop,
    dispatchEvent: () => false,
  }),
})

// vaul reads `transform || webkitTransform || mozTransform` on pointer release and expects a
// string; jsdom returns '' for the first and nothing for the others.
if (!('mozTransform' in document.documentElement.style)) {
  Object.defineProperty(CSSStyleDeclaration.prototype, 'mozTransform', {
    configurable: true,
    get: () => 'none',
  })
}

// Radix primitives and vaul call these in jsdom.
define(window.HTMLElement.prototype, 'scrollIntoView', noop)
define(window.HTMLElement.prototype, 'hasPointerCapture', () => false)
define(window.HTMLElement.prototype, 'setPointerCapture', noop)
define(window.HTMLElement.prototype, 'releasePointerCapture', noop)
define(
  globalThis,
  'ResizeObserver',
  class {
    observe = noop
    unobserve = noop
    disconnect = noop
  },
)

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
})

beforeEach(() => {
  resetMockDb()
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  localStorage.clear()
  sessionStorage.clear()
  globalThis.__mediaMatches = undefined
})

afterAll(() => {
  server.close()
})
