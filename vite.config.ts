import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: '/sig/',

    plugins: [
      react(),
      tailwindcss(),

      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',

        manifest: {
          name: 'Secure Messenger',
          short_name: 'Messenger',
          description: 'Mensajería privada entre dos dispositivos',
          theme_color: '#ffffff',
          background_color: '#ffffff',
          display: 'standalone',
          start_url: '/sig/',
          scope: '/sig/',
          icons: [
            {
              src: '/sig/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: '/sig/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
            },
          ],
        },
      }),
    ],

    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },

    server: {
      hmr: process.env.DISABLE_HMR !== 'true',

      watch:
        process.env.DISABLE_HMR === 'true'
          ? {
              ignored: ['**/*'],
            }
          : undefined,
    },
  };
});
