import { describe, expect, it } from 'vitest';
import { resolveManifestUrl, resolvePackageAssetUrl } from './manifest-url.js';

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
});
