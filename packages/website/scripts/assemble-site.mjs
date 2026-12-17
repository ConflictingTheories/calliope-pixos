#!/usr/bin/env node
/**
 * Assembles a self-contained static publish bundle in `packages/website/dist/`
 * suitable for deployment to any static host (Netlify, Cloudflare Pages, GitHub Pages, S3)
 * or serving directly via `PIXOS_SITE_DIR=packages/website/dist npm start`.
 *
 * Bundle layout:
 *   dist/
 *     index.html, docs.html, store.html, games.html, creator.html, config.js
 *     assets/, css/, js/, data/, docs/
 *     editor/   <- copied from packages/editor/build (when built)
 *     console/  <- copied from packages/console/build (when built)
 *     demos/    <- copied from packages/demos
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const websiteRoot = resolve(__dirname, '..');
const repoRoot = resolve(websiteRoot, '..', '..');
const distDir = resolve(websiteRoot, 'dist');

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

const STATIC_ENTRIES = [
  'index.html',
  'docs.html',
  'store.html',
  'games.html',
  'creator.html',
  'config.js',
  'catalog.json',
  'assets',
  'css',
  'js',
  'data',
  'docs',
  'packs',
];

for (const entry of STATIC_ENTRIES) {
  const src = resolve(websiteRoot, entry);
  if (existsSync(src)) {
    cpSync(src, resolve(distDir, entry), {
      recursive: true,
      filter: candidate => !candidate.endsWith(`${resolve(websiteRoot, 'assets', 'README.md')}`),
    });
  }
}

const APP_BUNDLES = [
  { src: resolve(repoRoot, 'packages', 'editor', 'build'), dest: resolve(distDir, 'editor'), name: 'editor' },
  { src: resolve(repoRoot, 'packages', 'console', 'build'), dest: resolve(distDir, 'console'), name: 'console' },
  { src: resolve(repoRoot, 'packages', 'demos'), dest: resolve(distDir, 'demos'), name: 'demos' },
];

const EXCLUDED_DEMO_DIRS = new Set(['__tests__', 'node_modules', 'portraits_raw']);
const EXCLUDED_DEMO_FILE_RE = /(?:build-archive\.mjs|art-renderer\.mjs|overlay-renderer\.mjs|README\.md|\.test\.js|\.py|\.DS_Store)$/;

for (const bundle of APP_BUNDLES) {
  if (!existsSync(bundle.src)) {
    console.warn(`[assemble-site] Skipping ${bundle.name} (not found at ${bundle.src})`);
    continue;
  }
  cpSync(bundle.src, bundle.dest, {
    recursive: true,
    filter: src => {
      if (src.includes(`${resolve(bundle.src, 'node_modules')}`) || src.endsWith('.DS_Store')) {
        return false;
      }
      if (bundle.name === 'demos') {
        const rel = src.slice(bundle.src.length).replace(/^[/\\]/, '');
        if (!rel) return true;
        const segments = rel.split(/[/\\]/);
        if (segments.some(seg => EXCLUDED_DEMO_DIRS.has(seg))) return false;
        if (EXCLUDED_DEMO_FILE_RE.test(rel)) return false;
      }
      return true;
    },
  });
}

console.log(`Assembled publishable static site bundle at ${distDir}`);

const consoleCatalogSrc = resolve(repoRoot, 'packages', 'console', 'public', 'demos', 'catalog.json');
if (existsSync(consoleCatalogSrc)) {
  mkdirSync(resolve(distDir, 'demos'), { recursive: true });
  cpSync(consoleCatalogSrc, resolve(distDir, 'demos', 'catalog.json'));
}

const sharedFontSrc = resolve(repoRoot, 'packages', 'console', 'public', 'pixospritz');
if (existsSync(sharedFontSrc)) {
  cpSync(sharedFontSrc, resolve(distDir, 'pixospritz'), { recursive: true });
}

// Disable Jekyll processing on GitHub Pages so all static assets serve directly
writeFileSync(resolve(distDir, '.nojekyll'), '');

// Verify every downloadPath/archiveUrl in ecosystem.json exists in dist/ (ECO-02, ECO-04)
const ecoPath = resolve(distDir, 'data', 'ecosystem.json');
if (existsSync(ecoPath)) {
  const eco = JSON.parse(readFileSync(ecoPath, 'utf8'));
  const missing = [];
  for (const item of eco.catalog || []) {
    for (const field of ['downloadPath', 'archiveUrl']) {
      const val = item[field];
      if (!val || /^https?:\/\//i.test(val)) continue;
      const target = resolve(distDir, val.replace(/^\/+/, ''));
      if (!existsSync(target)) {
        missing.push(`${item.id}.${field} -> ${val}`);
      }
    }
  }
  if (missing.length > 0) {
    console.error('[assemble-site] Missing published assets in dist/:\n  - ' + missing.join('\n  - '));
    process.exit(1);
  }
}
