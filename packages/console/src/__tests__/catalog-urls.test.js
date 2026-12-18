import { describe, expect, it } from 'vitest';
import {
  resolvePackageAssetUrl,
  normalizeDemoAssetUrl,
  buildStudioRemixUrl,
} from '../manifestUrl.js';
import { DEMO_CATALOG_URLS } from '../App.jsx';

// ECO-03: The console must prefer its own catalog and never silently load
// the website catalog as a fallback.
describe('ECO-03 · Console demo catalog URL resolution', () => {
  it('prefers the console catalog over the website catalog', () => {
    const websiteCatalogUrls = DEMO_CATALOG_URLS.filter(
      u => u.includes('catalog.json') && !u.includes('demos/')
    );
    expect(websiteCatalogUrls).toEqual([]);
  });

  it('includes the console catalog at a predictable root path', () => {
    expect(DEMO_CATALOG_URLS).toContain('/demos/catalog.json');
  });

  it('resolves console catalog URL from any path', () => {
    expect(resolvePackageAssetUrl('/demos/catalog.json')).toBe('/demos/catalog.json');
  });

  it('resolves relative console catalog URLs', () => {
    expect(resolvePackageAssetUrl('../demos/catalog.json')).toBe('../demos/catalog.json');
    expect(resolvePackageAssetUrl('./demos/catalog.json')).toBe('./demos/catalog.json');
  });

  it('normalizes website /packages/demos/ URLs to /demos/ (defensive)', () => {
    expect(normalizeDemoAssetUrl('/packages/demos/emberfall-haven/emberfall-haven.pxz')).toBe(
      '../demos/emberfall-haven/emberfall-haven.pxz'
    );
    expect(normalizeDemoAssetUrl('/packages/demos/balamb-garden/manifest.json')).toBe(
      '../demos/balamb-garden/manifest.json'
    );
  });

  it('builds Studio deep-links from console catalog pxz URLs', () => {
    expect(buildStudioRemixUrl({ pxz: '../demos/emberfall-haven/emberfall-haven.pxz' })).toBe(
      '../editor/index.html?pxz=..%2Fdemos%2Femberfall-haven%2Femberfall-haven.pxz'
    );
    expect(buildStudioRemixUrl({ demo: 'balamb-garden' })).toBe(
      '../editor/index.html?demo=balamb-garden'
    );
  });
});
