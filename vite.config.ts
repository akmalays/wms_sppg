import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        // Manifest dan pendaftaran worker ditangani src/utils/pwa.ts agar hanya aktif di route dashboard.
        manifest: false,
        injectRegister: false,
        workbox: {
          globPatterns: ['**/*.{js,css,html}'],
          globIgnores: ['**/ort*'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          navigateFallbackDenylist: [/^\/assets\//, /^\/api\//, /\.[a-z0-9]+$/i],
        },
      }),
    ],
    resolve: {
      alias: [
        { find: /^@\//, replacement: `${path.resolve(__dirname, '.')}/` },
        { find: 'jsqr', replacement: path.resolve(__dirname, 'node_modules/jsqr/dist/jsQR.js') },
      ],
    },
    optimizeDeps: {
      include: ['jsqr'],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
