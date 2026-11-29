import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    target: 'es2022',
  },
  plugins: [
    VitePWA({
      // A new version installs itself in the background and is used on the next visit.
      registerType: 'autoUpdate',
      injectRegister: null, // registered in main.ts
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Morse Code Trainer',
        short_name: 'Morse',
        description: 'A toy you key Morse code on. Tap for a dit, hold for a dah.',
        start_url: './#/play',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#FFF6E5',
        theme_color: '#FFF6E5',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Everything the app needs, fonts included, so it works with no network at all.
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2}'],
        // Routes live in the hash, so every page is index.html.
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
