import { defineConfig } from '@vite-pwa/assets-generator/config'

export default defineConfig({
  images: ['public/notification-badge.svg'],
  manifestIconsEntry: false,
  preset: {
    transparent: {
      sizes: [96],
      padding: 0,
      resizeOptions: { background: '#00000000' },
    },
    maskable: { sizes: [] },
    apple: { sizes: [] },
    png: { compressionLevel: 9, palette: false },
    assetName: () => 'notification-badge-96x96.png',
  },
})
