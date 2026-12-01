import { defineConfig } from '@playwright/test'
import base from './playwright.config'

/**
 * Same projects as `playwright.config.ts`, on a private port and build directory, for running the
 * e2e while another preview server owns :4173 (or while a user's dev servers run):
 * `E2E_PORT=4181 npx playwright test -c playwright.admin.config.ts`.
 */
const port = Number(process.env.E2E_PORT ?? 4181)
const outDir = 'dist-e2e-admin'
const baseURL = `http://localhost:${String(port)}`

export default defineConfig({
  ...base,
  use: { ...base.use, baseURL },
  webServer: {
    command: `npm run build:mock -- --outDir ${outDir} --emptyOutDir && npx vite preview --mode mock --outDir ${outDir} --port ${String(port)} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 240_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
})
