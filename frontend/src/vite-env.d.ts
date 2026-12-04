/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** `"true"`: every API call is resolved in-page by the MSW handlers. */
  readonly VITE_API_MOCKS?: string
  /** Simulated mock latency, `"150-400"` or `"0"`. */
  readonly VITE_MOCK_LATENCY_MS?: string
  /** Backend origin for the dev proxy (`npm run dev:backend`). */
  readonly VITE_BACKEND_URL?: string
  readonly VITE_BUILD_REF?: string
  readonly VITE_BUILD_SHA?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** `package.json` version, injected by Vite. */
declare const __APP_VERSION__: string
