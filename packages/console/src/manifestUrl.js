/**
 * @fileoverview URL validation, query-string parsing, embed snippet generation,
 * and Studio remix link builders for the PixoSpritz Console player.
 */

const UNSAFE_SCHEME_RE = /^\s*(javascript|vbscript|data|file):/i;
const URI_SCHEME_RE = /^[a-z][a-z\d+.-]*:/i;
const HTTP_SCHEME_RE = /^https?:/i;
const QUALIFIED_OR_RELATIVE_RE = /^(?:https?:)?\/\//i;
const DEMO_SLUG_RE = /^[a-z0-9-]+$/i;

const DEFAULT_EMBED_ORIGIN = 'https://pixospritz.com';
const DEFAULT_EMBED_PATH = '/console/';
const DEFAULT_EMBED_WIDTH = 960;
const DEFAULT_EMBED_HEIGHT = 540;
const DEFAULT_EDITOR_PATH = '../editor/index.html';
const MAX_ERROR_URL_PREVIEW = 64;

/**
 * Returns `true` when `raw` is a safe relative path or `http(s):` URL
 * (rejecting protocol-relative URLs and `javascript:`/`data:`/`file:` schemes).
 *
 * @param {unknown} raw Candidate URL string.
 * @returns {boolean}
 */
export function isSafePackageUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || UNSAFE_SCHEME_RE.test(trimmed)) return false;
  // Block protocol-relative URLs (e.g. //evil.example/pkg.pxz)
  if (trimmed.startsWith('//')) return false;
  if (URI_SCHEME_RE.test(trimmed)) {
    return HTTP_SCHEME_RE.test(trimmed);
  }
  return true;
}

/**
 * Extracts and validates the `?manifest=` query parameter.
 *
 * @param {string} [search=window.location.search] URL query string.
 * @returns {string|null} Trimmed safe URL, or `null` if absent/unsafe.
 */
export function resolveManifestUrl(search = window.location.search) {
  const params = new URLSearchParams(search);
  if (!params.has('manifest')) return null;
  const val = params.get('manifest') || '';
  return isSafePackageUrl(val) ? val.trim() : null;
}

/**
 * Extracts and validates the `?pxz=` query parameter.
 *
 * @param {string} [search=window.location.search] URL query string.
 * @returns {string|null} Trimmed safe URL, or `null` if absent/unsafe.
 */
export function resolvePxzUrl(search = window.location.search) {
  const params = new URLSearchParams(search);
  if (!params.has('pxz')) return null;
  const val = params.get('pxz') || '';
  return isSafePackageUrl(val) ? val.trim() : null;
}

/**
 * Returns `true` when the `?embed=` query parameter requests compact embed mode.
 *
 * @param {string} [search=window.location.search] URL query string.
 * @returns {boolean}
 */
export function resolveEmbedMode(search = window.location.search) {
  const params = new URLSearchParams(search);
  const raw = params.get('embed');
  if (raw === null) return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

/**
 * Returns `true` when the `?standalone=` query parameter requests standalone player lockdown
 * (used by itch.io / self-hosted web export bundles to hide launcher & Studio chrome).
 *
 * @param {string} [search=window.location.search] URL query string.
 * @returns {boolean}
 */
export function resolveStandaloneMode(search = window.location.search) {
  const params = new URLSearchParams(search);
  const raw = params.get('standalone');
  if (raw === null) return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

/**
 * Rewrites workspace-relative `/packages/demos/...` URLs into hosted `../demos/...` paths.
 *
 * @param {string} url Candidate asset URL.
 * @returns {string}
 */
export function normalizeDemoAssetUrl(url) {
  if (typeof url !== 'string') return url;
  const trimmed = url.trim();
  if (trimmed.startsWith('/packages/demos/')) {
    return `../demos/${trimmed.slice('/packages/demos/'.length)}`;
  }
  return trimmed;
}

/**
 * Validates and resolves a package/manifest URL against `/spritz/` when bare.
 *
 * @param {string} url Package or manifest URL.
 * @returns {string} Resolved safe URL.
 * @throws {Error} When `url` fails safety validation.
 */
export function resolvePackageAssetUrl(url) {
  if (!isSafePackageUrl(url)) {
    throw new Error(
      `Blocked unsafe package URL: "${String(url || '').slice(0, MAX_ERROR_URL_PREVIEW)}"`
    );
  }
  const trimmed = normalizeDemoAssetUrl(url);
  if (
    QUALIFIED_OR_RELATIVE_RE.test(trimmed) ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('../')
  ) {
    return trimmed;
  }
  return `/spritz/${trimmed}`;
}

/**
 * Builds a shareable `?embed=1` player URL for a `.pxz` archive or manifest.
 *
 * @param {object} [options]
 * @param {string} [options.manifest] Manifest URL.
 * @param {string} [options.pxz] `.pxz` archive URL (takes precedence over `manifest`).
 * @param {string} [options.origin] Host origin.
 * @param {string} [options.pathname] Console pathname.
 * @returns {string}
 */
export function buildEmbedUrl({
  manifest,
  pxz,
  origin = typeof window !== 'undefined' ? window.location.origin : DEFAULT_EMBED_ORIGIN,
  pathname = typeof window !== 'undefined' ? window.location.pathname : DEFAULT_EMBED_PATH,
} = {}) {
  const params = new URLSearchParams();
  params.set('embed', '1');
  if (pxz && isSafePackageUrl(pxz)) {
    params.set('pxz', pxz.trim());
  } else if (manifest && isSafePackageUrl(manifest)) {
    params.set('manifest', manifest.trim());
  }
  const cleanOrigin = String(origin || '').replace(/\/+$/, '');
  const cleanPath = String(pathname || '/').startsWith('/')
    ? String(pathname || '/')
    : `/${pathname}`;
  return `${cleanOrigin}${cleanPath}?${params.toString()}`;
}

/**
 * Escapes special characters for safe interpolation into double-quoted HTML attributes.
 * @param {unknown} value
 * @returns {string}
 */
function escapeHtmlAttr(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Generates an embeddable `<iframe>` HTML snippet for a PixoSpritz game.
 *
 * @param {object} [options]
 * @param {string} [options.title='PixoSpritz Game'] Accessible iframe title.
 * @param {string} [options.manifest] Manifest URL.
 * @param {string} [options.pxz] `.pxz` archive URL.
 * @param {string} [options.origin] Host origin.
 * @param {string} [options.pathname] Console pathname.
 * @param {number} [options.width=960] Iframe width in pixels.
 * @param {number} [options.height=540] Iframe height in pixels.
 * @returns {string}
 */
export function buildEmbedSnippet({
  title = 'PixoSpritz Game',
  manifest,
  pxz,
  origin,
  pathname,
  width = DEFAULT_EMBED_WIDTH,
  height = DEFAULT_EMBED_HEIGHT,
} = {}) {
  const src = buildEmbedUrl({ manifest, pxz, origin, pathname });
  const w = Number(width) || DEFAULT_EMBED_WIDTH;
  const h = Number(height) || DEFAULT_EMBED_HEIGHT;
  return `<iframe src="${escapeHtmlAttr(src)}" title="${escapeHtmlAttr(title)}" width="${w}" height="${h}" style="border:0;border-radius:8px;overflow:hidden;" allow="autoplay; fullscreen; gamepad" allowfullscreen></iframe>`;
}

/**
 * Builds a deep link to open a `.pxz` cartridge or demo inside PixoSpritz Studio.
 *
 * @param {object} [options]
 * @param {string} [options.pxz] `.pxz` archive URL.
 * @param {string} [options.demo] Demo slug identifier.
 * @param {string} [options.editorPath='../editor/index.html'] Relative or absolute Studio URL.
 * @returns {string|null}
 */
export function buildStudioRemixUrl({ pxz, demo, editorPath = DEFAULT_EDITOR_PATH } = {}) {
  if (pxz && isSafePackageUrl(pxz)) {
    return `${editorPath}?pxz=${encodeURIComponent(pxz.trim())}`;
  }
  if (demo && DEMO_SLUG_RE.test(String(demo).trim())) {
    return `${editorPath}?demo=${encodeURIComponent(String(demo).trim())}`;
  }
  return null;
}
