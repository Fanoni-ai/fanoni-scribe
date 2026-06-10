import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // autoUpdate replaces the cached SW + assets on every visit without
      // requiring the user to accept a prompt. Critical during active dev so
      // a stale precache doesn't render an old build over a new backend.
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Fanoni Scribe',
        short_name: 'Scribe',
        description: 'Ambient AI scribe — record a visit, sign a SOAP note.',
        theme_color: '#181310',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // /design/ is the V2 prototype served verbatim as a static page —
        // the SPA's navigation fallback must not swallow it, and its ~2MB
        // single-file bundle stays out of the precache.
        globIgnores: ['design/**'],
        navigateFallbackDenylist: [/^\/api/, /^\/design/],
        // Tell the new SW to take over immediately, drop old caches.
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  server: {
    port: 5200,
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
