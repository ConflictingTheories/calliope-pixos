const UNSAFE_SCHEME_RE = /^\s*(javascript|vbscript|data|file):/i;

export function isSafePackageUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || UNSAFE_SCHEME_RE.test(trimmed)) return false;
  // Block protocol-relative URLs (e.g. //evil.example/pkg.pxz)
  if (trimmed.startsWith('//')) return false;
  if (/^[a-z][a-z\d+.-]*:/i.test(trimmed)) {
    return /^https?:/i.test(trimmed);
  }
  return true;
}

export function resolveManifestUrl(search = window.location.search) {
  const params = new URLSearchParams(search);
  if (!params.has('manifest')) return null;
  const val = params.get('manifest') || '';
  return isSafePackageUrl(val) ? val.trim() : null;
}

export function resolvePxzUrl(search = window.location.search) {
  const params = new URLSearchParams(search);
  if (!params.has('pxz')) return null;
  const val = params.get('pxz') || '';
  return isSafePackageUrl(val) ? val.trim() : null;
}

export function resolveEmbedMode(search = window.location.search) {
  const params = new URLSearchParams(search);
  const raw = params.get('embed');
  if (raw === null) return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

export function normalizeDemoAssetUrl(url) {
  if (typeof url !== 'string') return url;
  const trimmed = url.trim();
  if (trimmed.startsWith('/packages/demos/')) {
    return `../demos/${trimmed.slice('/packages/demos/'.length)}`;
  }
  return trimmed;
}

export function resolvePackageAssetUrl(url) {
  if (!isSafePackageUrl(url)) {
    throw new Error(`Blocked unsafe package URL: "${String(url || '').slice(0, 64)}"`);
  }
  const trimmed = normalizeDemoAssetUrl(url);
  if (
    /^(?:https?:)?\/\//i.test(trimmed) ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('../')
  ) {
    return trimmed;
  }
  return `/spritz/${trimmed}`;
}

export function buildEmbedUrl({
  manifest,
  pxz,
  origin = typeof window !== 'undefined' ? window.location.origin : 'https://pixospritz.com',
  pathname = typeof window !== 'undefined' ? window.location.pathname : '/console/',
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

function escapeHtmlAttr(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildEmbedSnippet({
  title = 'PixoSpritz Game',
  manifest,
  pxz,
  origin,
  pathname,
  width = 960,
  height = 540,
} = {}) {
  const src = buildEmbedUrl({ manifest, pxz, origin, pathname });
  return `<iframe src="${escapeHtmlAttr(src)}" title="${escapeHtmlAttr(title)}" width="${Number(width) || 960}" height="${Number(height) || 540}" style="border:0;border-radius:8px;overflow:hidden;" allow="autoplay; fullscreen; gamepad" allowfullscreen></iframe>`;
}

export function buildStudioRemixUrl({ pxz, demo, editorPath = '../editor/index.html' } = {}) {
  if (pxz && isSafePackageUrl(pxz)) {
    return `${editorPath}?pxz=${encodeURIComponent(pxz.trim())}`;
  }
  if (demo && /^[a-z0-9-]+$/i.test(String(demo).trim())) {
    return `${editorPath}?demo=${encodeURIComponent(String(demo).trim())}`;
  }
  return null;
}
