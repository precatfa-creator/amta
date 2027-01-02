import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {execSync} from 'child_process';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

/** The commit this build comes from, so the About page can compare it with GitHub. */
function getCommit(): string {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA;
  try {
    return execSync('git rev-parse HEAD', {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).trim();
  } catch {
    return '';
  }
}

// Installed apps keep an icon until its address changes: raise ?v= in the manifest when the art changes.
export default defineConfig(() => {
  return {
    define: {
      __AMTA_COMMIT__: JSON.stringify(getCommit()),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-192x192.png', 'pwa-maskable-512x512.png', 'notification-badge-96x96.png', 'push-sw.js'],
        manifest: {
          id: '/',
          name: 'Amta — أمتى',
          short_name: 'Amta',
          description: 'Calm personal scheduling and productivity assistant for appointments, commitments, availability, and reliable reminders.',
          theme_color: '#8F84B8',
          background_color: '#F7F5FB',
          display: 'standalone',
          display_override: ['standalone', 'window-controls-overlay'],
          orientation: 'portrait-primary',
          lang: 'en',
          dir: 'ltr',
          prefer_related_applications: false,
          launch_handler: {
            client_mode: 'focus-existing',
          },
          start_url: '/',
          scope: '/',
          categories: ['productivity', 'lifestyle'],
          shortcuts: [
            {
              name: 'Quick Add',
              short_name: 'Add',
              description: 'Quickly register an appointment or commitment',
              url: '/?action=quick-add',
              icons: [{src: '/pwa-192x192.png?v=2', sizes: '192x192', type: 'image/png'}],
            },
            {
              name: 'Calendar',
              short_name: 'Calendar',
              description: 'Check schedule and availability',
              url: '/?view=calendar',
              icons: [{src: '/pwa-192x192.png?v=2', sizes: '192x192', type: 'image/png'}],
            },
            {
              name: 'Assistant',
              short_name: 'Ask Amta',
              description: 'Ask Amta about your schedule',
              url: '/?view=assistant',
              icons: [{src: '/pwa-192x192.png?v=2', sizes: '192x192', type: 'image/png'}],
            },
          ],
          icons: [
            {
              src: '/pwa-192x192.png?v=2',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png?v=2',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          importScripts: ['/push-sw.js'],
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,otf,mp3}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 12,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'classic',
        },
      }),
    ],
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: false as const,
      ws: false as const,
    },
  };
});
