import { describe, it, expect } from 'vitest';
import { PACK_CATEGORIES, validatePackArchive } from '../src/pack.js';
import { validateEcosystemCatalog } from '../../../scripts/build-catalog.mjs';

describe('PixoPack (.pxpack) spec & validator', () => {
  it('defines all 10 canonical Studio asset categories', () => {
    expect(PACK_CATEGORIES).toEqual([
      'tilesets',
      'sprites',
      'overlays',
      'characters',
      'vfx',
      'cutscenes',
      'ui',
      'templates',
      'scripts',
      'audio',
    ]);
  });

  it('validates a well-formed pack archive across Studio categories', () => {
    const packJson = {
      format: 'pixopack',
      formatVersion: '1.0.0',
      id: 'hero-pack',
      name: 'Hero Pack',
      version: '1.0.0',
      contents: {
        overlays: [{ id: 'cloak', files: ['overlays/cloak.png'] }],
        vfx: [{ id: 'spark', files: ['vfx/spark.json'] }],
      },
    };
    const res = validatePackArchive(
      ['pack.json', 'overlays/cloak.png', 'vfx/spark.json'],
      packJson
    );
    expect(res.valid).toBe(true);
    expect(res.issues.filter(i => i.severity === 'error')).toHaveLength(0);
  });

  it('rejects unknown categories, unsafe paths, and missing archive files', () => {
    const packJson = {
      format: 'pixopack',
      id: 'bad-pack',
      name: 'Bad Pack',
      version: '1.0.0',
      contents: {
        bogus: [{ files: ['bogus/a.txt'] }],
        sprites: [{ files: ['../escape.png', 'sprites/missing.png'] }],
      },
    };
    const res = validatePackArchive(['pack.json'], packJson);
    expect(res.valid).toBe(false);
    const codes = res.issues.map(i => i.code);
    expect(codes).toContain('unknown-pack-category');
    expect(codes).toContain('unsafe-pack-path');
    expect(codes).toContain('missing-pack-file');
  });

  it('validates all store .pxpack and .pxz entries in packages/website/data/ecosystem.json', async () => {
    const res = await validateEcosystemCatalog();
    expect(res.errors).toEqual([]);
    expect(res.valid).toBe(true);
  });
});
