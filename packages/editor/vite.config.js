import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'fs';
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
          // Heavy capabilities split into on-demand chunks.
          // Tool panels themselves code-split via React.lazy (see
          // src/shell/toolRegistry.js); these entries keep the big
          // third-party and engine payloads out of the initial shell bundle.
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('monaco-editor')) return 'monaco-editor';
              if (id.includes('lucide-react')) return 'lucide-icons';
              if (id.includes('jszip')) return 'jszip';
              if (id.includes('@zip.js')) return 'zip-js';
              if (
                id.includes('/react/') ||
                id.includes('/react-dom/') ||
                id.includes('scheduler')
              ) {
                return 'react-vendor';
              }
            }
            if (id.includes('/packages/core-js/src/')) return 'pixospritz-core';
            if (id.includes('/packages/specs/')) return 'pixospritz-specs';
            return undefined;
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
        '@pixospritz/tokens/tokens.css': path.resolve(__dirname, '../tokens/tokens.css'),
        '@pixospritz/ui/styles.css': path.resolve(__dirname, '../ui/src/styles.css'),
        '@pixospritz/ui/runtime/TacticalHudOverlay.css': path.resolve(
          __dirname,
          '../ui/src/runtime/TacticalHudOverlay.css'
        ),
        '@pixospritz/ui/runtime': path.resolve(__dirname, '../ui/src/runtime/index.js'),
        '@pixospritz/ui/studio': path.resolve(__dirname, '../ui/src/studio/index.js'),
        '@pixospritz/ui': path.resolve(__dirname, '../ui/src/index.jsx'),
        '@Components': path.resolve(__dirname, '../core-js/src/components'),
        '@Engine': path.resolve(__dirname, '../core-js/src/engine'),
        '@Spritz': path.resolve(__dirname, '../core-js/src/spritz'),
      },
      extensions: ['.js', '.jsx', '.json'],
    },
    server: {
      port: 3001,
      strictPort: Boolean(process.env.TAURI_ENV_PLATFORM),
      open: false,
    },
    plugins: [
      react(),
      {
        name: 'serve-editor-demos',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url) {
              const parsedUrl = new URL(req.url, 'http://localhost');
              if (parsedUrl.pathname === '/editor' || parsedUrl.pathname === '/editor/') {
                req.url = `/index.html${parsedUrl.search}`;
              } else if (parsedUrl.pathname.startsWith('/editor/')) {
                req.url = `${parsedUrl.pathname.slice('/editor'.length)}${parsedUrl.search}`;
              }
            }
            const reqPath = new URL(req.url, 'http://localhost').pathname;
            const demosRoot = path.resolve(__dirname, '../../demos');
            let rel = null;
            if (reqPath.startsWith('/packages/demos/')) {
              rel = decodeURIComponent(reqPath.slice('/packages/demos/'.length));
            } else if (reqPath.startsWith('/demos/')) {
              rel = decodeURIComponent(reqPath.slice('/demos/'.length));
            }
            if (rel) {
              const filePath = path.resolve(demosRoot, rel);
              if (
                filePath.startsWith(`${demosRoot}${path.sep}`) &&
                fs.existsSync(filePath) &&
                fs.lstatSync(filePath).isFile()
              ) {
                const ext = path.extname(filePath).toLowerCase();
                res.setHeader(
                  'Content-Type',
                  ext === '.pxz'
                    ? 'application/x-pixospritz+zip'
                    : ext === '.json'
                      ? 'application/json'
                      : 'application/octet-stream'
                );
                if (req.method === 'HEAD') {
                  res.statusCode = 200;
                  res.end();
                  return;
                }
                res.end(fs.readFileSync(filePath));
                return;
              }
            }
            next();
          });
        },
        closeBundle() {
          const demosRoot = path.resolve(__dirname, '../../demos');
          const outDemos = path.resolve(__dirname, 'build/demos');
          if (!fs.existsSync(demosRoot)) return;
          const copyPxz = (srcDir, destDir) => {
            for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
              const srcPath = path.join(srcDir, entry.name);
              const destPath = path.join(destDir, entry.name);
              if (entry.isDirectory()) {
                copyPxz(srcPath, destPath);
              } else if (entry.name.endsWith('.pxz')) {
                fs.mkdirSync(destDir, { recursive: true });
                fs.copyFileSync(srcPath, destPath);
              }
            }
          };
          copyPxz(demosRoot, outDemos);
        },
      },
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: null,
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.js',
        injectManifest: {
          rollupFormat: 'iife',
          globPatterns: ['./**/*.{js,css,png,ttf,wasm,zip}', './*.{html,ico,png,js,json}'],
          // Keep Monaco + its web workers and optional community-labs template chunks on-demand
          // so initial PWA install stays fast while all 6 Core Starters remain offline-ready.
          globIgnores: [
            '**/monaco-editor-*.js',
            '**/editor.worker-*.js',
            '**/json.worker-*.js',
            '**/souls-lite-*.js',
            '**/survival-horror-*.js',
            '**/tactical-stealth-*.js',
            '**/spatial-puzzle-*.js',
            '**/first-person-shooter-*.js',
            '**/infinite-world-*.js',
            '**/city-builder-*.js',
            '**/multiplayer-plaza-*.js',
            '**/life-sim-*.js',
            '**/action-platformer-*.js',
            '**/rail-shooter-*.js',
            '**/space-shooter-*.js',
            '**/pixel-art-challenge-*.js',
            '**/animated-podcast-*.js',
            '**/blank-*.js',
          ],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        },
        includeManifestIcons: false,
        manifest: {
          short_name: 'PixoSpritz Studio',
          name: 'PixoSpritz Studio',
          description: 'Create 2.5HD worlds, cutscenes, and portable .pxz cartridges.',
          start_url: './index.html',
          display: 'fullscreen',
          theme_color: '#000000',
          background_color: '#ffffff',
          orientation: 'any',
          categories: ['utilities'],
          icons: [
            {
              src: './assets/icons/icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './assets/icons/icon-192x192.png',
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
