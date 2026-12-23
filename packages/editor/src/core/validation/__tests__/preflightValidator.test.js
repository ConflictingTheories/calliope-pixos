import { describe, it, expect } from 'vitest';
import {
  runPreflightValidation,
  readPngDimensions,
  ARM_MAX_TEXTURE_DIM,
} from '../preflightValidator.js';

function makeFakePng(width, height) {
  const buf = new Uint8Array(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(buf.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return buf;
}

describe('M2-01: Automated Pre-Flight Package Validator', () => {
  it('reads PNG dimensions from IHDR header bytes', () => {
    expect(readPngDimensions(makeFakePng(512, 256))).toEqual({ width: 512, height: 256 });
    expect(readPngDimensions(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it('passes a clean package and flags missing assets, broken portals, and oversized ARM textures', async () => {
    const cleanFiles = new Map([
      [
        'manifest.json',
        JSON.stringify({
          formatVersion: '1.2.0',
          title: 'Demo Game',
          version: '1.0.0',
          maps: ['town', 'cave'],
          initialZones: ['town'],
          modes: ['explore'],
          tilesets: ['base'],
          sprites: ['hero'],
        }),
      ],
      [
        'maps/town/map.json',
        JSON.stringify({
          tileset: 'base',
          sprites: [{ id: 'hero', type: 'hero' }],
          portals: [{ id: 'to_cave', x: 5, y: 1, targetMap: 'cave', targetPortal: 'from_town' }],
        }),
      ],
      ['maps/town/cells.json', '[]'],
      [
        'maps/cave/map.json',
        JSON.stringify({
          tileset: 'base',
          portals: [{ id: 'from_town', x: 1, y: 1, targetMap: 'town', targetPortal: 'to_cave' }],
        }),
      ],
      ['maps/cave/cells.json', '[]'],
      ['tilesets/base/tileset.json', '{}'],
      ['sprites/hero.json', '{}'],
      ['textures/atlas.png', makeFakePng(512, 512)],
    ]);

    const cleanRes = await runPreflightValidation(cleanFiles);
    expect(cleanRes.valid).toBe(true);
    expect(cleanRes.errors).toBe(0);
    expect(cleanRes.warnings).toBe(0);

    // Introduce a broken portal target, missing script ref, and 2048x2048 texture (> ARM budget)
    cleanFiles.set(
      'maps/town/map.json',
      JSON.stringify({
        tileset: 'base',
        selectTrigger: 'triggers/missing_click.pxs',
        portals: [{ id: 'bad_portal', x: 2, y: 2, targetMap: 'nonexistent_map' }],
      })
    );
    cleanFiles.set('textures/huge_bg.png', makeFakePng(ARM_MAX_TEXTURE_DIM * 2, 2048));

    const brokenRes = await runPreflightValidation(cleanFiles);
    expect(brokenRes.valid).toBe(false);
    expect(brokenRes.issues.some(i => i.code === 'broken-portal-target')).toBe(true);
    expect(brokenRes.issues.some(i => i.code === 'missing-script-ref')).toBe(true);
    expect(brokenRes.issues.some(i => i.code === 'arm-texture-budget')).toBe(true);
    expect(brokenRes.stats.oversizedTextures).toBe(1);
  });

  it('reads zip.js fs.FS archives and validates targetZone portals cleanly', async () => {
    const makeEntry = (name, fullName, content) => ({
      name,
      fullName,
      directory: false,
      getText: async () => (typeof content === 'string' ? content : ''),
      getUint8Array: async () =>
        content instanceof Uint8Array ? content : new TextEncoder().encode(content),
    });
    const fakeZipJs = {
      root: {
        children: [
          makeEntry(
            'manifest.json',
            'manifest.json',
            JSON.stringify({
              formatVersion: '1.2.0',
              title: 'ZipJS Demo',
              version: '1.0.0',
              maps: ['sanctuary', 'grotto'],
              initialZones: ['sanctuary'],
            })
          ),
          {
            name: 'maps',
            directory: true,
            children: [
              {
                name: 'sanctuary',
                directory: true,
                children: [
                  makeEntry(
                    'map.json',
                    'maps/sanctuary/map.json',
                    JSON.stringify({
                      portals: [{ id: 'p1', x: 1, y: 1, targetZone: 'grotto' }],
                    })
                  ),
                  makeEntry('cells.json', 'maps/sanctuary/cells.json', '[]'),
                ],
              },
              {
                name: 'grotto',
                directory: true,
                children: [
                  makeEntry('map.json', 'maps/grotto/map.json', JSON.stringify({})),
                  makeEntry('cells.json', 'maps/grotto/cells.json', '[]'),
                ],
              },
            ],
          },
        ],
      },
    };
    const res = await runPreflightValidation(fakeZipJs);
    expect(res.valid).toBe(true);
    expect(res.errors).toBe(0);
  });

  it('errors on legacy mode setup/update patterns lacking pixos.register_mode or returned callback', async () => {
    const legacyFiles = new Map([
      [
        'manifest.json',
        JSON.stringify({
          formatVersion: '1.2.0',
          title: 'Legacy Mode Test',
          version: '1.0.0',
          maps: ['town'],
          initialZones: ['town'],
          modes: ['platformer'],
        }),
      ],
      ['maps/town/map.json', JSON.stringify({ mode: 'platformer' })],
      ['maps/town/cells.json', '[]'],
      ['modes/platformer/setup.pxs', 'function onStart()\n  pixos.set_flag("ok", true)\nend'],
      ['modes/platformer/update.pxs', 'function onUpdate(dt)\nend'],
    ]);

    const res = await runPreflightValidation(legacyFiles);
    expect(res.valid).toBe(false);
    const modeErrors = res.issues.filter(
      i => i.code === 'legacy-mode-contract' && i.severity === 'error'
    );
    expect(modeErrors.length).toBe(2);
  });

  it('reports ARM RG353V (core-c) parity summary in stats.armCompat', async () => {
    const armFiles = new Map([
      [
        'manifest.json',
        JSON.stringify({
          formatVersion: '1.2.0',
          title: 'RG353V Parity Test',
          version: '1.0.0',
          maps: ['town'],
          initialZones: ['town'],
          byoc: { enabled: true, policy: 'base-only' },
        }),
      ],
      ['maps/town/map.json', JSON.stringify({})],
      ['maps/town/cells.json', '[]'],
      ['shaders/aurora.pxsl', '@shader "Aurora"'],
      ['textures/atlas.png', makeFakePng(512, 512)],
    ]);

    const res = await runPreflightValidation(armFiles);
    expect(res.stats.armCompat.compatible).toBe(true);
    expect(res.stats.armCompat.packageWithinBudget).toBe(true);
    expect(res.stats.armCompat.oversizedTextures).toBe(0);
    expect(res.stats.armCompat.customShaders).toBe(1);
    expect(res.stats.armCompat.byocEnabled).toBe(true);
    expect(res.stats.armCompat.notes.length).toBe(2);
    expect(res.stats.pocketProfile.ready).toBe(true);
    expect(res.stats.pocketProfile.badge).toBe('Pocket Ready ✓');
  });

  it('Pre-Flight Cartridge Doctor flags 0 KB audio, out-of-bounds entities, and PixoScript syntax errors', async () => {
    const brokenFiles = new Map([
      [
        'manifest.json',
        JSON.stringify({
          formatVersion: '1.2.0',
          title: 'Doctor Test',
          version: '1.0.0',
          maps: ['town'],
          initialZones: ['town'],
          sprites: ['hero'],
        }),
      ],
      [
        'maps/town/map.json',
        JSON.stringify({
          bounds: [0, 0, 10, 10],
          sprites: [{ id: 'hero', type: 'hero', pos: [25, 4, 0] }],
        }),
      ],
      ['maps/town/cells.json', '[]'],
      ['sprites/hero.json', '{}'],
      ['audio/empty_theme.wav', new Uint8Array(0)],
      ['scripts/broken.pxs', 'pixos.show_banner("oops"'],
    ]);

    const res = await runPreflightValidation(brokenFiles);
    expect(res.valid).toBe(false);
    const codes = res.issues.map(i => i.code);
    expect(codes).toContain('empty-audio-file');
    expect(codes).toContain('entity-out-of-bounds');
    expect(codes).toContain('pixoscript-syntax-error');
    expect(res.issues.every(i => typeof i.filePath === 'string')).toBe(true);
  });
});
