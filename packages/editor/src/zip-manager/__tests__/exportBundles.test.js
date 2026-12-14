import { describe, expect, it } from 'vitest';
import { buildDesktopReleaseBundle, buildItchWebBundle } from '../exportBundles.js';

describe('Publish & Export Wizard Bundles (Audit 6.2)', () => {
  it('builds a standalone web / itch.io ZIP containing game.pxz, index.html, and README-ITCH.txt', async () => {
    const fakePxz = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
    const zip = buildItchWebBundle({
      name: 'emberfall-remix',
      meta: { title: 'Emberfall Remix', version: '1.2.0', settings: { resolution: [1280, 720] } },
      pxzBytes: fakePxz,
    });

    expect(zip.file('game.pxz')).toBeTruthy();
    const html = await zip.file('index.html').async('string');
    const readme = await zip.file('README-ITCH.txt').async('string');
    expect(html).toContain('<title>Emberfall Remix</title>');
    expect(html).toContain('emberfall-remix.pxz');
    expect(readme).toContain('1280x720');
  });

  it('builds a desktop / Steam release bundle containing assets/game.pxz, release-config.json, and BUILD-DESKTOP.md', async () => {
    const fakePxz = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
    const zip = buildDesktopReleaseBundle({
      name: 'Tactics Trial',
      meta: {
        title: 'Tactics Trial',
        version: '2.0.0',
        settings: { resolution: [960, 540], fullscreen: true },
      },
      pxzBytes: fakePxz,
    });

    expect(zip.file('assets/game.pxz')).toBeTruthy();
    expect(await zip.file('steam_appid.txt').async('string')).toBe('480\n');
    const cfg = JSON.parse(await zip.file('release-config.json').async('string'));
    expect(cfg).toMatchObject({
      appId: 'com.pixospritz.tactics-trial',
      productName: 'Tactics Trial',
      version: '2.0.0',
      window: { width: 960, height: 540, fullscreen: true },
      bundledGame: 'assets/game.pxz',
    });
    expect(await zip.file('BUILD-DESKTOP.md').async('string')).toContain(
      'pixospritz-player-desktop'
    );
  });
});
