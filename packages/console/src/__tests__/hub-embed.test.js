import { describe, expect, it } from 'vitest';
import {
  resolvePxzUrl,
  resolveEmbedMode,
  buildEmbedUrl,
  buildEmbedSnippet,
} from '../manifestUrl.js';

describe('PixoSpritz Hub embed and cartridge URLs', () => {
  it('resolves pxz cartridge URLs and embed chromeless mode', () => {
    expect(resolvePxzUrl('')).toBeNull();
    expect(resolvePxzUrl('?pxz=')).toBeNull();
    expect(resolvePxzUrl('?pxz=demos%2Femberfall-haven%2Femberfall-haven.pxz')).toBe(
      'demos/emberfall-haven/emberfall-haven.pxz'
    );

    expect(resolveEmbedMode('')).toBe(false);
    expect(resolveEmbedMode('?embed=0')).toBe(false);
    expect(resolveEmbedMode('?embed=1')).toBe(true);
    expect(resolveEmbedMode('?embed=true')).toBe(true);
    expect(resolveEmbedMode('?embed=YES')).toBe(true);
  });

  it('builds shareable embed URLs and escaped embed snippets', () => {
    const url = buildEmbedUrl({
      manifest: 'demos/emberfall-haven/manifest.json',
      origin: 'https://example.test',
      pathname: '/console/',
    });
    expect(url).toBe(
      'https://example.test/console/?embed=1&manifest=demos%2Femberfall-haven%2Fmanifest.json'
    );

    const snippet = buildEmbedSnippet({
      title: 'Emberfall Haven',
      pxz: 'demos/emberfall-haven/emberfall-haven.pxz',
      origin: 'https://example.test',
      pathname: '/console/',
      width: 1280,
      height: 720,
    });
    expect(snippet).toContain('embed=1&amp;pxz=demos%2Femberfall-haven%2Femberfall-haven.pxz');
    expect(snippet).toContain('width="1280" height="720"');
    expect(snippet).toContain('allowfullscreen');
  });

  it('strictly accepts .pxz/.zip cartridges and rejects deprecated .svrn and non-playable .pxpack asset packs', async () => {
    const { isPlayableCartridgeUrl } = await import('../hooks/useCartridgeLoader.js');
    expect(isPlayableCartridgeUrl('demos/emberfall-haven/emberfall-haven.pxz')).toBe(true);
    expect(isPlayableCartridgeUrl('https://cdn.example/game.zip?v=2')).toBe(true);
    expect(isPlayableCartridgeUrl('https://cdn.example/old.svrn')).toBe(false);
    expect(isPlayableCartridgeUrl('/packs/hero-rig-pack.pxpack')).toBe(false);
  });
});
