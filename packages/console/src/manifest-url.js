export function resolveManifestUrl(search = window.location.search) {
  const params = new URLSearchParams(search);
  if (params.has('manifest')) return params.get('manifest') || null;
  return null;
}

export function resolvePackageAssetUrl(url) {
  if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(url) || url.startsWith('/')) {
    return url;
  }
  return `/spritz/${url}`;
}
