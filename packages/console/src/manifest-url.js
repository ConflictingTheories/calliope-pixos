export function resolveManifestUrl(search = window.location.search) {
  const params = new URLSearchParams(search);
  if (params.has('manifest')) return params.get('manifest') || null;
  return null;
}

export function resolvePxzUrl(search = window.location.search) {
  const params = new URLSearchParams(search);
  if (params.has('pxz')) return params.get('pxz') || null;
  return null;
}

export function resolveEmbedMode(search = window.location.search) {
  const params = new URLSearchParams(search);
  const raw = params.get('embed');
  if (raw === null) return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

export function resolvePackageAssetUrl(url) {
  if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(url) || url.startsWith('/')) {
    return url;
  }
  return `/spritz/${url}`;
}

export function buildEmbedUrl({
  manifest,
  pxz,
  origin = typeof window !== 'undefined' ? window.location.origin : 'https://pixospritz.com',
  pathname = typeof window !== 'undefined' ? window.location.pathname : '/console/',
} = {}) {
  const params = new URLSearchParams();
  params.set('embed', '1');
  if (pxz) {
    params.set('pxz', pxz);
  } else if (manifest) {
    params.set('manifest', manifest);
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
