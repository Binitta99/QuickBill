import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}', '**/*latin-opsz-normal*.woff2'],
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'shop-images',
              expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      manifest: {
        id: '/quickbill',
        name: 'QuickBill',
        short_name: 'QuickBill',
        description: 'Offline-first billing for small shops.',
        theme_color: '#176b3b',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'quickbill-icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'quickbill-icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'quickbill-maskable-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        screenshots: [
          {
            src: 'screenshot-1.png',
            sizes: '1920x1080',
            type: 'image/png',
            form_factor: 'wide',
            label: 'QuickBill dashboard'
          },
          {
            src: 'screenshot-2.png',
            sizes: '1920x1080',
            type: 'image/png',
            form_factor: 'wide',
            label: 'QuickBill billing screen'
          }
        ],
        shortcuts: [
          {
            name: 'New bill',
            short_name: 'Bill',
            description: 'Start a new customer bill.',
            url: '/bill/new',
            icons: [{ src: 'quickbill-icon-192.png', sizes: '192x192', type: 'image/png' }]
          },
          {
            name: 'Items',
            short_name: 'Items',
            description: 'Open the item list.',
            url: '/items',
            icons: [{ src: 'quickbill-icon-192.png', sizes: '192x192', type: 'image/png' }]
          },
          {
            name: 'Customer ledger',
            short_name: 'Ledger',
            description: 'Open customer accounts.',
            url: '/ledger',
            icons: [{ src: 'quickbill-icon-192.png', sizes: '192x192', type: 'image/png' }]
          }
        ]
      }
    })
  ]
});