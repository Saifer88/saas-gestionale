/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const backend = mode === 'backend'
  const appName = env.VITE_BUILD_REF === 'master' ? 'Gestionale Dev' : 'Gestionale'

  return {
    plugins: [
      {
        name: 'pwa-install-name',
        transformIndexHtml: {
          order: 'pre',
          handler: (html) => html.replace('%VITE_PWA_NAME%', appName),
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'prompt',
        injectRegister: false,
        devOptions: { enabled: false },
        includeAssets: ['favicon.ico', 'logo.svg', 'apple-touch-icon-180x180.png', 'theme-init.js'],
        injectManifest: {
          // App shell only (JS, CSS, HTML, fonts, icons): the API is online-only and never cached.
          globPatterns: ['**/*.{js,css,html,woff2,png,svg,ico}'],
          // Italian UI: Latin subsets only (other subsets load on demand via unicode-range).
          globIgnores: [
            'deployment.js',
            '**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2',
          ],
          manifestTransforms: [
            (entries) => ({
              manifest: entries.filter((entry) => entry.url !== 'manifest.webmanifest'),
              warnings: [],
            }),
          ],
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        },
        manifest: {
          id: '/',
          name: appName,
          short_name: appName,
          description: 'Gestionale per lo studio di personal training',
          lang: 'it',
          dir: 'ltr',
          start_url: '/panoramica',
          scope: '/',
          display: 'standalone',
          orientation: 'any',
          background_color: '#fbf9f6',
          theme_color: '#a26a37',
          icons: [
            { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            {
              src: 'maskable-icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          // Android: "Condividi" a contact from WhatsApp/Contacts → the service worker (src/sw.ts).
          share_target: {
            action: '/condividi',
            method: 'POST',
            enctype: 'multipart/form-data',
            params: {
              title: 'title',
              text: 'text',
              url: 'url',
              files: [
                {
                  name: 'contact',
                  accept: ['text/vcard', 'text/x-vcard', 'text/directory', '.vcf', '.vcard'],
                },
              ],
            },
          },
          shortcuts: [
            {
              name: 'Agenda',
              short_name: 'Agenda',
              url: '/agenda',
              icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Clienti',
              short_name: 'Clienti',
              url: '/clienti',
              icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Spese',
              short_name: 'Spese',
              url: '/spese',
              icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Servizi',
              short_name: 'Servizi',
              url: '/servizi',
              icons: [{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    server: {
      port: 5173,
      proxy: backend
        ? {
            '/api': { target: env.VITE_BACKEND_URL ?? 'http://localhost:8080', changeOrigin: true },
          }
        : undefined,
    },
    preview: {
      port: 4173,
    },
    test: {
      globals: true,
      environment: 'jsdom',
      environmentOptions: { jsdom: { url: 'http://localhost:3000' } },
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      css: false,
      // Requests go through fetch and are answered by msw/node (src/mocks/node.ts).
      env: { VITE_API_MOCKS: 'false', VITE_MOCK_LATENCY_MS: '0' },
    },
  }
})
