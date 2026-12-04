import { generateKeyPairSync } from 'node:crypto'
import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'
import { bootstrap } from './e2e/postgres/account'

const api = 'http://127.0.0.1:18084'
const baseURL = 'http://127.0.0.1:4184'
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 })

export default defineConfig({
  testDir: './e2e/postgres',
  outputDir: '../target/pwa-smoke-results',
  forbidOnly: base.forbidOnly,
  use: { ...base.use, ...devices['Desktop Chrome'], baseURL },
  webServer: [
    {
      command: 'java -jar ../target/quarkus-app/quarkus-run.jar',
      url: `${api}/q/health/ready`,
      env: {
        QUARKUS_HTTP_PORT: '18084',
        QUARKUS_HTTP_HOST: '127.0.0.1',
        DB_URL: 'jdbc:postgresql://127.0.0.1:55484/postgres',
        DB_USER: 'gestionale',
        DB_PASSWORD: 'smoke',
        JWT_PRIVATE_KEY: keys.privateKey
          .export({ type: 'pkcs8', format: 'der' })
          .toString('base64'),
        JWT_PUBLIC_KEY: keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
        BOOTSTRAP_ADMIN_EMAIL: bootstrap.email,
        BOOTSTRAP_ADMIN_PASSWORD: bootstrap.password,
        CORS_ORIGINS: baseURL,
      },
    },
    {
      // Build in production mode (no in-page gap handlers); only preview needs the /api proxy.
      command:
        'npm run build -- --outDir ../target/pwa-smoke-dist --emptyOutDir && vite preview --mode backend --host 127.0.0.1 --port 4184 --strictPort --outDir ../target/pwa-smoke-dist',
      env: { VITE_BACKEND_URL: api, VITE_API_MOCKS: 'false' },
      url: baseURL,
      timeout: 180_000,
    },
  ],
})
