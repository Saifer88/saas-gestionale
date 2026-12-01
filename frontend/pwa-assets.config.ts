import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

/**
 * PWA icons from the temporary logo (`npm run gen:icons`). Outputs are checked in to `public/`:
 * pwa-64x64, pwa-192x192, pwa-512x512, maskable-icon-512x512, apple-touch-icon-180x180, favicon.ico.
 */
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    maskable: {
      ...minimal2023Preset.maskable,
      padding: 0.3,
      resizeOptions: { background: '#178f86' },
    },
    apple: {
      ...minimal2023Preset.apple,
      resizeOptions: { background: '#178f86' },
    },
  },
  images: ['public/logo.svg'],
})
