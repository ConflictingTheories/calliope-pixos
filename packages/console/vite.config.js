import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  build: {
    outDir: 'build',
    sourcemap: false,
    minify: 'terser',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'react-vendor';
          }
          if (id.includes('packages/script/') || id.includes('packages/specs/')) {
            return 'pixospritz-runtime-support';
          }
          if (id.includes('packages/core-js/')) {
            return 'pixospritz-core';
          }
          return undefined;
        },
      },
    },
  },

  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(__dirname, 'src') },
      {
        find: '@pixospritz/tokens/tokens.css',
        replacement: path.resolve(__dirname, '../tokens/tokens.css'),
      },
      {
        find: '@pixospritz/ui/runtime/TacticalHudOverlay.css',
        replacement: path.resolve(__dirname, '../ui/src/runtime/TacticalHudOverlay.css'),
      },
      {
        find: '@pixospritz/ui/runtime',
        replacement: path.resolve(__dirname, '../ui/src/runtime/index.js'),
      },
      { find: '@Components', replacement: path.resolve(__dirname, '../core-js/src/components') },
      { find: '@Engine', replacement: path.resolve(__dirname, '../core-js/src/engine') },
      { find: '@Spritz', replacement: path.resolve(__dirname, '../core-js/src/spritz') },
      {
        find: /^pixospritz-core\/(.+)$/,
        replacement: `${path.resolve(__dirname, '../core-js/src')}/$1`,
      },
      {
        find: /^pixospritz-core$/,
        replacement: path.resolve(__dirname, '../core-js/src/index.jsx'),
      },
    ],
  },

  server: {
    port: 3000,
    strictPort: Boolean(process.env.TAURI_ENV_PLATFORM),
    open: !process.env.TAURI_ENV_PLATFORM,
    fs: {
      allow: ['..', '../..'],
    },
  },

  plugins: [
    react(),
    {
      name: 'serve-spritz-assets',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url) {
            const parsedUrl = new URL(req.url, 'http://localhost');
            if (parsedUrl.pathname === '/console' || parsedUrl.pathname === '/console/') {
              req.url = `/index.html${parsedUrl.search}`;
            } else if (parsedUrl.pathname.startsWith('/console/')) {
              req.url = `${parsedUrl.pathname.slice('/console'.length)}${parsedUrl.search}`;
            }
          }
          const requestPath = new URL(req.url, 'http://localhost').pathname;
          if (
            requestPath === '/demos/catalog.json' ||
            requestPath === '/spritz/demos/catalog.json'
          ) {
            const catalogPath = path.resolve(__dirname, 'public', 'demos', 'catalog.json');
            if (fs.existsSync(catalogPath)) {
              res.setHeader('Content-Type', 'application/json');
              if (req.method === 'HEAD') {
                res.statusCode = 200;
                res.end();
                return;
              }
              res.end(fs.readFileSync(catalogPath));
              return;
            }
          }
          const packageRoot = path.resolve(__dirname, '..');
          const demosRoot = path.resolve(__dirname, '../../demos');
          let baseDir = packageRoot;
          let relativePath = null;
          if (requestPath.startsWith('/spritz/demos/')) {
            baseDir = demosRoot;
            relativePath = decodeURIComponent(requestPath.slice('/spritz/demos/'.length));
          } else if (requestPath.startsWith('/packages/demos/')) {
            baseDir = demosRoot;
            relativePath = decodeURIComponent(requestPath.slice('/packages/demos/'.length));
          } else if (requestPath.startsWith('/demos/')) {
            baseDir = demosRoot;
            relativePath = decodeURIComponent(requestPath.slice('/demos/'.length));
          } else if (requestPath.startsWith('/spritz/')) {
            relativePath = decodeURIComponent(requestPath.slice('/spritz/'.length));
          }
          if (relativePath) {
            const filePath = path.resolve(baseDir, relativePath);
            if (!filePath.startsWith(`${baseDir}${path.sep}`)) {
              next();
              return;
            }
            if (fs.existsSync(filePath) && fs.lstatSync(filePath).isFile()) {
              res.setHeader('Content-Type', getContentType(filePath));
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
    },
  ],
});

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.json': 'application/json',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.html': 'text/html',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.xm': 'audio/xm',
    '.pxs': 'text/plain',
    '.pxc': 'text/plain',
    '.pxsl': 'text/plain',
    '.pxz': 'application/x-pixospritz+zip',
    '.pxa': 'application/x-pixospritz-avatar+zip',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
    '.obj': 'text/plain',
    '.mtl': 'text/plain',
  };
  return map[ext] || 'application/octet-stream';
}
