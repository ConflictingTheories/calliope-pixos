import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// This configuration mirrors the upstream editor setup.  It
// specifies a relative base path for correct asset resolution and
// registers the service worker for offline support using the
// injectManifest strategy.  Monaco editor is bundled locally for
// full offline support - no CDN dependencies.
export default defineConfig(() => {
  return {
    base: './',
    build: {
      outDir: 'build',
      // Increase chunk size warning limit for Monaco (it's large but necessary)
      chunkSizeWarningLimit: 2000,
      rollupOptions: {
        output: {
          // (P3-12) Heavy capabilities split into on-demand chunks.
          // Tool panels themselves code-split via React.lazy (see
          // src/shell/toolRegistry.js); these entries keep the big
          // third-party payloads out of the initial shell bundle.
          manualChunks: {
            'monaco-editor': ['monaco-editor'],
            html2canvas: ['html2canvas'],
          },
        },
      },
    },
    // Optimize Monaco dependencies
    optimizeDeps: {
      include: ['monaco-editor'],
    },
    resolve: {
      alias: {
        'pixospritz-core': path.resolve(__dirname, '../core-js/src'),
        'pixospritz-math': path.resolve(__dirname, '../math/src/index.js'),
        '@pixospritz/ui/styles.css': path.resolve(__dirname, '../ui/src/styles.css'),
        '@pixospritz/ui': path.resolve(__dirname, '../ui/src/index.jsx'),
        '@Components': path.resolve(__dirname, '../core-js/src/components'),
        '@Engine': path.resolve(__dirname, '../core-js/src/engine'),
        '@Spritz': path.resolve(__dirname, '../core-js/src/spritz'),
      },
      extensions: ['.js', '.jsx', '.json'],
    },
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.js',
        injectManifest: {
          rollupFormat: 'iife',
          globPatterns: ['./**/*.{js,css,png,ttf,wasm,zip}', './*.{html,ico,png,js,json}'],
          // Keep the large Monaco chunk on-demand rather than blocking initial PWA install
          globIgnores: ['**/monaco-editor-*.js'],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        },
        includeManifestIcons: false,
        manifest: {
          short_name: 'PixoSpritz Studio',
          name: 'PixoSpritz Studio',
          description: 'Create HD-2D worlds, cutscenes, and portable .pxz cartridges.',
          start_url: './index.html',
          display: 'fullscreen',
          theme_color: '#000000',
          background_color: '#ffffff',
          orientation: 'any',
          categories: ['utilities'],
          icons: [
            {
              src: '/assets/icons/icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/assets/icons/icon-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
          ],
        },
      }),
    ],
  };
});
