const LOCAL_MANIFEST = 'demos/example-spritz/manifest.local.json';
const NETWORK_MANIFEST = 'demos/example-spritz/manifest.network.json';

export function resolveManifestUrl(search = window.location.search) {
  const params = new URLSearchParams(search);
  if (params.has('manifest')) return params.get('manifest') || null;

  const network = params.get('network');
  if (network === 'true') return NETWORK_MANIFEST;
  return LOCAL_MANIFEST;
}

export function resolvePackageAssetUrl(url) {
  if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(url) || url.startsWith('/')) {
    return url;
  }
  return `/spritz/${url}`;
}
