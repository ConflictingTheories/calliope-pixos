/**
 * Static Asset Host for PixoSpritz (Local Dev + Production)
 *
 * Serves:
 *   /editor/*            -> packages/editor/build (or siteDir/editor)
 *   /console/*           -> packages/console/build (or siteDir/console)
 *   /demos/*             -> packages/demos (or siteDir/demos)
 *   /packages/demos/*    -> packages/demos (legacy alias)
 *   /*                   -> packages/website (or siteDir)
 *
 * Supports clean URLs (/docs, /store, /games, /creator) and trailing-slash
 * redirects for /editor and /console so Vite relative `./` assets always load.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.xm': 'audio/xm',
  '.pxz': 'application/octet-stream',
  '.pxpack': 'application/octet-stream',
  '.pxa': 'application/octet-stream',
  '.pxs': 'text/plain; charset=utf-8',
  '.pxc': 'text/plain; charset=utf-8',
  '.pxsl': 'text/plain; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.obj': 'text/plain; charset=utf-8',
  '.mtl': 'text/plain; charset=utf-8',
};

const CLEAN_HTML_ROUTES = {
  '/': 'index.html',
  '/docs': 'docs.html',
  '/store': 'store.html',
  '/games': 'games.html',
  '/creator': 'creator.html',
};

/**
 * Gets mime type.
 * @param {string} filePath - File path.
 * @returns {string}
 */
function getMimeType(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

/**
 * Handles safe resolve.
 * @param {*} baseDir - Base dir.
 * @param {string} relPath - Rel path.
 * @returns {string|null}
 */
function safeResolve(baseDir, relPath) {
  const normalized = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const full = path.resolve(baseDir, normalized);
  if (full !== baseDir && !full.startsWith(`${baseDir}${path.sep}`)) {
    return null;
  }
  return full;
}

/**
 * Handles serve file.
 * @param {import('http').IncomingMessage} req - Req.
 * @param {import('http').ServerResponse} res - Res.
 * @param {string} filePath - File path.
 * @returns {boolean}
 */
function serveFile(req, res, filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    const headers = {
      'Content-Type': getMimeType(filePath),
      'Content-Length': stat.size,
      'Cache-Control': filePath.endsWith('.html') ? 'no-cache' : 'public, max-age=300',
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    res.end(fs.readFileSync(filePath));
    return true;
  } catch {
    return false;
  }
}

/**
 * Creates static host.
 * @param {{ siteDir?: any }} [options] - Options.
 * @returns {Function}
 */
export function createStaticHost(options = {}) {
  const siteDir = options.siteDir || process.env.PIXOS_SITE_DIR || null;
  const websiteDir = siteDir || path.resolve(REPO_ROOT, 'packages', 'website');
  const editorDir = siteDir
    ? path.resolve(siteDir, 'editor')
    : path.resolve(REPO_ROOT, 'packages', 'editor', 'build');
  const consoleDir = siteDir
    ? path.resolve(siteDir, 'console')
    : path.resolve(REPO_ROOT, 'packages', 'console', 'build');
  const demosDir = siteDir
    ? path.resolve(siteDir, 'demos')
    : path.resolve(REPO_ROOT, 'packages', 'demos');

  const consoleCatalogPath = siteDir
    ? path.resolve(siteDir, 'demos', 'catalog.json')
    : path.resolve(REPO_ROOT, 'packages', 'console', 'public', 'demos', 'catalog.json');

  return function handleStaticRequest(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return false;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return false;
    }

    // Redirect /editor -> /editor/ and /console -> /console/ so relative `./` assets resolve
    if (pathname === '/editor' || pathname === '/console') {
      const target = `${pathname}/${url.search || ''}`;
      res.writeHead(302, { Location: target });
      res.end();
      return true;
    }

    // 1. Online Editor (/editor/*)
    if (pathname.startsWith('/editor/')) {
      const rel = pathname.slice('/editor/'.length) || 'index.html';
      const file = safeResolve(editorDir, rel);
      if (file && serveFile(req, res, file)) return true;
      if (!path.extname(rel)) {
        const fallback = safeResolve(editorDir, 'index.html');
        if (fallback && serveFile(req, res, fallback)) return true;
      }
      return false;
    }

    // 2. Online Console (/console/*)
    if (pathname.startsWith('/console/')) {
      const rel = pathname.slice('/console/'.length) || 'index.html';
      const file = safeResolve(consoleDir, rel);
      if (file && serveFile(req, res, file)) return true;
      if (!path.extname(rel)) {
        const fallback = safeResolve(consoleDir, 'index.html');
        if (fallback && serveFile(req, res, fallback)) return true;
      }
      return false;
    }

    // 2b. Shared engine fonts/assets (/pixospritz/*)
    if (pathname.startsWith('/pixospritz/')) {
      const rel = pathname.slice('/pixospritz/'.length);
      const fromConsole = safeResolve(path.resolve(consoleDir, 'pixospritz'), rel);
      if (fromConsole && serveFile(req, res, fromConsole)) return true;
      const fromPublic = safeResolve(
        path.resolve(REPO_ROOT, 'packages', 'console', 'public', 'pixospritz'),
        rel
      );
      if (fromPublic && serveFile(req, res, fromPublic)) return true;
      return false;
    }

    // 3. Playable Demos & Console Catalog (/demos/*, /spritz/demos/*, /packages/demos/*)
    if (pathname === '/demos/catalog.json' || pathname === '/spritz/demos/catalog.json') {
      if (serveFile(req, res, consoleCatalogPath)) return true;
    }

    if (
      pathname.startsWith('/demos/') ||
      pathname.startsWith('/spritz/demos/') ||
      pathname.startsWith('/packages/demos/')
    ) {
      const prefix = pathname.startsWith('/packages/demos/')
        ? '/packages/demos/'
        : pathname.startsWith('/spritz/demos/')
          ? '/spritz/demos/'
          : '/demos/';
      const rel = pathname.slice(prefix.length);
      const file = safeResolve(demosDir, rel);
      if (file && serveFile(req, res, file)) return true;
      return false;
    }

    // 4. Clean HTML aliases (/docs, /store, /games, /creator, /)
    const cleanTarget = CLEAN_HTML_ROUTES[pathname.replace(/\/$/, '') || '/'];
    if (cleanTarget) {
      const file = safeResolve(websiteDir, cleanTarget);
      if (file && serveFile(req, res, file)) return true;
    }

    // 5. Static website assets (HTML, docs/*.md, css, js, data, assets)
    const rel = pathname.replace(/^\/+/, '');
    if (rel) {
      const file = safeResolve(websiteDir, rel);
      if (file && serveFile(req, res, file)) return true;
    }

    return false;
  };
}

export default createStaticHost;
