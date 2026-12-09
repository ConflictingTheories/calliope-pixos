import { describe, expect, it } from 'vitest';
import {
  buildStudioRemixUrl,
  resolveManifestUrl,
  resolvePackageAssetUrl,
} from './manifest-url.js';

describe('console package URLs', () => {
  it('does not silently load a bundled example when no game was requested', () => {
    expect(resolveManifestUrl('')).toBeNull();
    expect(resolveManifestUrl('?network=true')).toBeNull();
  });

  it('preserves explicit manifest URLs and resolves package-relative URLs', () => {
    expect(resolveManifestUrl('?manifest=games%2Fdemo%2Fmanifest.json')).toBe(
      'games/demo/manifest.json'
    );
    expect(resolveManifestUrl('?manifest=')).toBeNull();
    expect(resolvePackageAssetUrl('games/forest/manifest.json')).toBe(
      '/spritz/games/forest/manifest.json'
    );
    expect(resolvePackageAssetUrl('https://example.test/manifest.json')).toBe(
      'https://example.test/manifest.json'
    );
    expect(resolvePackageAssetUrl('/custom/manifest.json')).toBe('/custom/manifest.json');
  });

  it('blocks unsafe URI schemes in manifest and asset URLs', () => {
    expect(resolveManifestUrl('?manifest=javascript:alert(1)')).toBeNull();
    expect(resolveManifestUrl('?manifest=data:text/html,hi')).toBeNull();
    expect(resolveManifestUrl('?manifest=file:///etc/passwd')).toBeNull();
    expect(() => resolvePackageAssetUrl('javascript:alert(1)')).toThrow(/unsafe/i);
  });

  it('builds safe Studio remix deep-link URLs for .pxz packages and demos', () => {
    expect(buildStudioRemixUrl({ pxz: '../demos/emberfall-haven/emberfall-haven.pxz' })).toBe(
      '../editor/index.html?pxz=..%2Fdemos%2Femberfall-haven%2Femberfall-haven.pxz'
    );
    expect(buildStudioRemixUrl({ demo: 'emberfall-haven' })).toBe(
      '../editor/index.html?demo=emberfall-haven'
    );
    expect(buildStudioRemixUrl({ pxz: 'javascript:alert(1)', demo: 'skyward-citadel' })).toBe(
      '../editor/index.html?demo=skyward-citadel'
    );
    expect(buildStudioRemixUrl({ pxz: 'javascript:alert(1)', demo: '../bad' })).toBeNull();
    expect(buildStudioRemixUrl({})).toBeNull();
  });
});
