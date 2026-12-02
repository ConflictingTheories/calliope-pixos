import { describe, expect, it } from 'vitest';
import { resolveManifestUrl, resolvePackageAssetUrl } from './manifest-url.js';

describe('console package URLs', () => {
  it('loads the local example manifest by default and for network=local', () => {
    const expected = 'demos/example-spritz/manifest.local.json';
    expect(resolveManifestUrl('')).toBe(expected);
    expect(resolveManifestUrl('?network=local')).toBe(expected);
  });

  it('selects the network manifest when requested', () => {
    expect(resolveManifestUrl('?network=true')).toBe('demos/example-spritz/manifest.network.json');
  });

  it('preserves explicit manifest URLs and resolves package-relative URLs', () => {
    expect(resolveManifestUrl('?manifest=games%2Fdemo%2Fmanifest.json')).toBe(
      'games/demo/manifest.json'
    );
    expect(resolveManifestUrl('?manifest=')).toBeNull();
    expect(resolvePackageAssetUrl('demos/example-spritz/manifest.local.json')).toBe(
      '/spritz/demos/example-spritz/manifest.local.json'
    );
    expect(resolvePackageAssetUrl('https://example.test/manifest.json')).toBe(
      'https://example.test/manifest.json'
    );
    expect(resolvePackageAssetUrl('/custom/manifest.json')).toBe('/custom/manifest.json');
  });
});
