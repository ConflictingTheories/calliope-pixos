#!/usr/bin/env node
/**
 * Assembles a self-contained static publish bundle in `packages/website/dist/`
 * for Cloudflare Workers Static Assets (`wrangler.toml`) or any static host
 * (Cloudflare Pages, GitHub Pages, S3), or serving directly via `PIXOS_SITE_DIR=packages/website/dist npm start`.
 *
 * Bundle layout:
 *   dist/
 *     index.html, docs.html, store.html, games.html, creator.html, config.js
 *     assets/, css/, js/, data/, docs/
 *     editor/   <- copied from packages/editor/build (when built)
 *     console/  <- copied from packages/console/build (when built)
 *     demos/    <- copied from demos
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateCatalogSeoPages, generateFormatLandingPages } from './generate-seo-pages.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const websiteRoot = resolve(__dirname, '..');
const repoRoot = resolve(websiteRoot, '..', '..');
const distDir = resolve(websiteRoot, 'dist');

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

// Keep website/css/tokens.css synchronized from the canonical @pixospritz/tokens package
const canonicalTokensSrc = resolve(repoRoot, 'packages', 'tokens', 'tokens.css');
if (existsSync(canonicalTokensSrc)) {
  mkdirSync(resolve(websiteRoot, 'css'), { recursive: true });
  cpSync(canonicalTokensSrc, resolve(websiteRoot, 'css', 'tokens.css'));
}

const STATIC_ENTRIES = [
  'index.html',
  'docs.html',
  'store.html',
  'games.html',
  'creator.html',
  'config.js',
  'catalog.json',
  'robots.txt',
  'sitemap.xml',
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
  {
    src: resolve(repoRoot, 'packages', 'editor', 'build'),
    dest: resolve(distDir, 'editor'),
    name: 'editor',
  },
  {
    src: resolve(repoRoot, 'packages', 'console', 'build'),
    dest: resolve(distDir, 'console'),
    name: 'console',
  },
  { src: resolve(repoRoot, 'demos'), dest: resolve(distDir, 'demos'), name: 'demos' },
];

// Publish only built demo archives (.pxz/.pxpack) and their manifest.json metadata.
// Raw unpacked demo sources live inside each .pxz archive and must not be duplicated into dist/.
const DEMO_PUBLISHED_FILE_RE = /(?:^manifest\.json|\.(?:pxz|pxpack))$/i;

for (const bundle of APP_BUNDLES) {
  if (!existsSync(bundle.src)) {
    console.warn(`[assemble-site] Skipping ${bundle.name} (not found at ${bundle.src})`);
    continue;
  }
  if (bundle.name === 'demos') {
    mkdirSync(bundle.dest, { recursive: true });
    for (const entry of readdirSync(bundle.src, { withFileTypes: true })) {
      if (
        entry.name.startsWith('.') ||
        entry.name === 'node_modules' ||
        entry.name === '__tests__'
      ) {
        continue;
      }
      const entrySrc = resolve(bundle.src, entry.name);
      if (entry.isDirectory()) {
        const files = readdirSync(entrySrc, { withFileTypes: true }).filter(
          child => child.isFile() && DEMO_PUBLISHED_FILE_RE.test(child.name)
        );
        if (files.length === 0) continue;
        const entryDest = resolve(bundle.dest, entry.name);
        mkdirSync(entryDest, { recursive: true });
        for (const child of files) {
          cpSync(resolve(entrySrc, child.name), resolve(entryDest, child.name));
        }
      } else if (entry.isFile() && DEMO_PUBLISHED_FILE_RE.test(entry.name)) {
        cpSync(entrySrc, resolve(bundle.dest, entry.name));
      }
    }
    continue;
  }
  const editorDemosSrc = resolve(repoRoot, 'packages', 'editor', 'build', 'demos');
  cpSync(bundle.src, bundle.dest, {
    recursive: true,
    filter: src =>
      !src.includes(`${resolve(bundle.src, 'node_modules')}`) &&
      !src.endsWith('.DS_Store') &&
      (bundle.name !== 'editor' ||
        (src !== editorDemosSrc && !src.startsWith(`${editorDemosSrc}/`))),
  });
}

console.log(`Assembled publishable static site bundle at ${distDir}`);

const consoleCatalogSrc = resolve(
  repoRoot,
  'packages',
  'console',
  'public',
  'demos',
  'catalog.json'
);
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

// Emit serve.json so `npm run dev:website` / `serve dist` serves index.html at
// `/`, `/editor/`, and `/console/` without stripping trailing slashes (which would
// break Vite's relative `./assets/` paths).
writeFileSync(
  resolve(distDir, 'serve.json'),
  `${JSON.stringify(
    {
      cleanUrls: false,
      trailingSlash: true,
      directoryListing: false,
      rewrites: [
        { source: '/', destination: '/index.html' },
        { source: '/editor', destination: '/editor/index.html' },
        { source: '/editor/', destination: '/editor/index.html' },
        { source: '/console', destination: '/console/index.html' },
        { source: '/console/', destination: '/console/index.html' },
      ],
    },
    null,
    2
  )}\n`
);

// Emit Cloudflare Pages _redirects and _headers so the assembled dist/ is
// ready to drop straight onto Cloudflare Pages without extra dashboard config.
const cfRedirects = [
  '/docs /docs.html 200',
  '/store /store.html 200',
  '/games /games.html 200',
  '/creator /creator.html 200',
  '/editor /editor/index.html 301',
  '/editor/* /editor/index.html 200',
  '/console /console/index.html 301',
  '/console/* /console/index.html 200',
].join('\n');
writeFileSync(resolve(distDir, '_redirects'), `${cfRedirects}\n`);

const cfHeaders = [
  '/*',
  '  X-Content-Type-Options: nosniff',
  '  X-Frame-Options: SAMEORIGIN',
  '  Referrer-Policy: strict-origin-when-cross-origin',
  '  Strict-Transport-Security: max-age=31536000; includeSubDomains',
  "  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; media-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https: wss:; worker-src 'self'; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self';",
  '',
  '/editor/*',
  "  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: wss: http://localhost:* ws://localhost:* blob: data:; worker-src 'self' blob:; frame-src 'self' blob:; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self';",
  '',
  '/console/*',
  '  ! X-Frame-Options',
  "  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: wss: blob: data:; worker-src 'self' blob:; frame-src 'self' blob:; frame-ancestors *; object-src 'none'; base-uri 'self'; form-action 'self';",
  '',
  '/*.html',
  '  Cache-Control: public, max-age=0, must-revalidate',
  '',
  '/editor/assets/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/console/assets/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/*.pxz',
  '  Content-Type: application/octet-stream',
  '  Cache-Control: public, max-age=3600',
  '',
  '/*.pxpack',
  '  Content-Type: application/octet-stream',
  '  Cache-Control: public, max-age=3600',
  '',
  '/*.pxa',
  '  Content-Type: application/octet-stream',
  '  Cache-Control: private, max-age=300, must-revalidate',
].join('\n');
writeFileSync(resolve(distDir, '_headers'), `${cfHeaders}\n`);

// Generate static SEO detail pages for catalog items (games & .pxpack kits)
const rootPkg = JSON.parse(readFileSync(resolve(repoRoot, 'package.json'), 'utf8'));
const siteOrigin = String(rootPkg.homepage || '').replace(/\/+$/, '');
const ecoPathForSeo = resolve(distDir, 'data', 'ecosystem.json');
let catalogSeoRoutes = [];
if (existsSync(ecoPathForSeo)) {
  const ecoData = JSON.parse(readFileSync(ecoPathForSeo, 'utf8'));
  catalogSeoRoutes = generateCatalogSeoPages(distDir, ecoData.catalog || [], { siteOrigin });
}
const formatLandingRoutes = generateFormatLandingPages(distDir, { siteOrigin });

// Generate robots.txt, sitemap.xml, and absolute OG image URLs from root package.json homepage
if (siteOrigin) {
  const today = new Date().toISOString().slice(0, 10);
  writeFileSync(
    resolve(distDir, 'robots.txt'),
    `User-agent: *\nAllow: /\n\nSitemap: ${siteOrigin}/sitemap.xml\n`
  );
  const sitemapNs = ['http:', '', 'www.sitemaps.org', 'schemas', 'sitemap', '0.9'].join('/');
  const routes = [
    { path: '/', freq: 'weekly', prio: '1.0' },
    { path: '/games', freq: 'weekly', prio: '0.9' },
    { path: '/store', freq: 'weekly', prio: '0.9' },
    { path: '/docs', freq: 'weekly', prio: '0.8' },
    { path: '/creator', freq: 'monthly', prio: '0.7' },
    ...formatLandingRoutes,
    ...catalogSeoRoutes,
  ];
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<urlset xmlns="${sitemapNs}">`,
    ...routes.map(
      r =>
        `  <url>\n    <loc>${siteOrigin}${r.path}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${r.freq}</changefreq>\n    <priority>${r.prio}</priority>\n  </url>`
    ),
    '</urlset>\n',
  ].join('\n');
  writeFileSync(resolve(distDir, 'sitemap.xml'), xml);

  for (const htmlFile of ['index.html', 'games.html', 'store.html', 'docs.html', 'creator.html']) {
    const htmlPath = resolve(distDir, htmlFile);
    if (!existsSync(htmlPath)) continue;
    const raw = readFileSync(htmlPath, 'utf8');
    const updated = raw.replace(
      /content="assets\/og-card\.png"/g,
      `content="${siteOrigin}/assets/og-card.png"`
    );
    if (updated !== raw) writeFileSync(htmlPath, updated);
  }
}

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
    console.error(
      '[assemble-site] Missing published assets in dist/:\n  - ' + missing.join('\n  - ')
    );
    process.exit(1);
  }
}
