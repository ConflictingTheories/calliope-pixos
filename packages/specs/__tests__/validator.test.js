// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  validateManifest,
  validateMap,
  validateSave,
  validateSprite,
  validateUiTheme,
  validatePack,
  ISSUE_CODES,
} from '../src/validator.js';
import { migrateManifest, listMigrations, LATEST_FORMAT_VERSION } from '../src/migrations/index.js';

function fixture(path) {
  return JSON.parse(readFileSync(new URL(`../fixtures/${path}`, import.meta.url), 'utf8'));
}

function codes(result) {
  return result.issues.map(i => i.code).sort();
}

describe('validator (P1-03)', () => {
  it('accepts the valid-minimal fixture with zero errors', () => {
    const r = validateManifest(fixture('valid-minimal/manifest.json'));
    expect(r.valid).toBe(true);
    expect(r.issues.filter(i => i.severity === 'error')).toEqual([]);
  });

  it('accepts the valid-full fixture', () => {
    const r = validateManifest(fixture('valid-full/manifest.json'));
    expect(r.valid).toBe(true);
  });

  it('flags missing required fields with stable codes and paths', () => {
    const r = validateManifest(fixture('invalid-missing-required/manifest.json'));
    expect(r.valid).toBe(false);
    expect(codes(r)).toContain(ISSUE_CODES.MISSING_REQUIRED);
    const paths = r.issues.map(i => i.path);
    expect(paths).toContain('title');
    expect(paths).toContain('initialZones');
  });

  it('flags bad semver, wrong types, and out-of-range values', () => {
    const r = validateManifest(fixture('invalid-bad-values/manifest.json'));
    expect(r.valid).toBe(false);
    expect(codes(r)).toContain(ISSUE_CODES.PATTERN_MISMATCH); // version
    expect(codes(r)).toContain(ISSUE_CODES.WRONG_TYPE); // initialZones string
    expect(codes(r)).toContain(ISSUE_CODES.ARRAY_LENGTH); // resolution [480]
    expect(codes(r)).toContain(ISSUE_CODES.OUT_OF_RANGE); // musicVolume 2.5
  });

  it('rejects empty initialZones (minItems)', () => {
    const r = validateManifest(fixture('edge-empty-initial-zones/manifest.json'));
    expect(r.valid).toBe(false);
    expect(codes(r)).toContain(ISSUE_CODES.ARRAY_LENGTH);
  });

  it('allows unknown fields but reports them as info (P1-02 hook pending)', () => {
    const r = validateManifest(fixture('edge-unknown-fields/manifest.json'));
    expect(r.valid).toBe(true);
    const unknown = r.issues.filter(i => i.code === ISSUE_CODES.UNKNOWN_FIELD);
    expect(unknown.length).toBeGreaterThan(0);
    expect(unknown.every(i => i.severity === 'info')).toBe(true);
    expect(unknown[0].path).toBe('futureField');
  });

  it('every issue has a stable shape {code, path, message, severity}', () => {
    const r = validateManifest(fixture('invalid-bad-values/manifest.json'));
    for (const issue of r.issues) {
      expect(typeof issue.code).toBe('string');
      expect(typeof issue.path).toBe('string');
      expect(typeof issue.message).toBe('string');
      expect(['error', 'warning', 'info']).toContain(issue.severity);
    }
  });

  it('rejects non-object documents', () => {
    for (const bad of [null, 42, 'nope', []]) {
      const r = validateManifest(bad);
      expect(r.valid).toBe(false);
      expect(codes(r)).toContain(ISSUE_CODES.NOT_AN_OBJECT);
    }
  });

  it('validates map / sprite / save fixtures', () => {
    expect(validateMap(fixture('maps/valid-tilemap.json')).valid).toBe(true);
    expect(validateMap(fixture('maps/invalid-no-bounds.json')).valid).toBe(false);
    expect(validateSprite(fixture('sprites/valid-hero.json')).valid).toBe(true);
    expect(validateSprite(fixture('sprites/invalid-no-src.json')).valid).toBe(false);
    expect(validateSave(fixture('saves/valid-save.json')).valid).toBe(true);
  });

  it('validates manifest.shadows, map.vfxHooks, and uiTheme schema without unknown-field warnings', () => {
    const manifest = {
      ...fixture('valid-minimal/manifest.json'),
      shadows: {
        enabled: true,
        spriteShadowMode: 'pixel-vfx',
        strength: 0.45,
        pixelVfx: { resolution: 32, dither: true },
      },
      postProcessing: {
        bloom: { enabled: true, intensity: 0.5 },
        filmGrain: { enabled: true, intensity: 0.15 },
      },
    };
    const mRes = validateManifest(manifest);
    expect(mRes.valid).toBe(true);
    expect(mRes.issues.filter(i => i.code === ISSUE_CODES.UNKNOWN_FIELD)).toEqual([]);

    const map = {
      ...fixture('maps/valid-tilemap.json'),
      vfxHooks: { ambient: 'vfx/embers.vfx.json', onEnter: 'vfx/spark.vfx.json' },
    };
    const mapRes = validateMap(map);
    expect(mapRes.valid).toBe(true);
    expect(mapRes.issues.filter(i => i.code === ISSUE_CODES.UNKNOWN_FIELD)).toEqual([]);

    expect(validateUiTheme({ id: 'retro-gold', name: 'Retro Gold' }).valid).toBe(true);
    expect(validateUiTheme('not-an-object').valid).toBe(false);
  });

  it('resolves local JSON-Pointer $ref definitions (e.g. pack.schema.json)', () => {
    const validPack = {
      format: 'pixopack',
      formatVersion: '1.0.0',
      id: 'starter-kit',
      name: 'Starter Kit',
      version: '1.0.0',
      contents: {
        tilesets: [{ id: 'village', files: ['tilesets/village/tileset.json'] }],
      },
    };
    expect(validatePack(validPack).valid).toBe(true);

    const invalidPack = {
      ...validPack,
      contents: {
        tilesets: [{ id: 'village', files: [] }], // violates minItems: 1 inside #/definitions/entries
      },
    };
    const res = validatePack(invalidPack);
    expect(res.valid).toBe(false);
    expect(codes(res)).toContain(ISSUE_CODES.ARRAY_LENGTH);
  });

  it('produces no console output (pure)', () => {
    const spy = [];
    // eslint-disable-next-line no-console
    const orig = console.log;
    // eslint-disable-next-line no-console
    console.log = (...a) => spy.push(a);
    try {
      validateManifest(fixture('valid-full/manifest.json'));
      validateManifest(fixture('invalid-bad-values/manifest.json'));
    } finally {
      // eslint-disable-next-line no-console
      console.log = orig;
    }
    expect(spy).toEqual([]);
  });
});

describe('migrations (v1.2.0 clean break)', () => {
  it('rejects missing and pre-1.2.0 legacy format versions in migrateManifest', () => {
    expect(() =>
      migrateManifest({ title: 'No Version', version: '1.0.0', initialZones: ['z'] })
    ).toThrow(/minimum supported/);
    expect(() => migrateManifest(fixture('invalid-legacy-version/manifest.json'))).toThrow(
      /minimum supported/
    );
    expect(() =>
      migrateManifest({ ...fixture('valid-minimal/manifest.json'), formatVersion: '1.1.0' })
    ).toThrow(/minimum supported/);
  });

  it('rejects legacy format versions and deprecated format alias in validateManifest', () => {
    const legacyV1 = validateManifest(fixture('invalid-legacy-version/manifest.json'));
    expect(legacyV1.valid).toBe(false);
    expect(codes(legacyV1)).toContain('format-version-unsupported');

    const legacyV11 = validateManifest({
      ...fixture('valid-minimal/manifest.json'),
      formatVersion: '1.1.0',
    });
    expect(legacyV11.valid).toBe(false);
    expect(codes(legacyV11)).toContain('format-version-unsupported');

    const noVersion = { ...fixture('valid-minimal/manifest.json') };
    delete noVersion.formatVersion;
    const missing = validateManifest(noVersion);
    expect(missing.valid).toBe(false);
    expect(codes(missing)).toContain('format-version-missing');

    const oldFormat = validateManifest({
      ...fixture('valid-minimal/manifest.json'),
      format: 'pixozine',
    });
    expect(oldFormat.valid).toBe(false);
  });

  it('does not mutate its input and is an idempotent no-op for v1.2.0 manifests', () => {
    const current = fixture('valid-minimal/manifest.json');
    const snapshot = JSON.stringify(current);
    const once = migrateManifest(current);
    expect(JSON.stringify(current)).toBe(snapshot);
    expect(once.from).toBe('1.2.0');
    expect(once.to).toBe('1.2.0');
    expect(once.applied).toEqual([]);
    expect(JSON.stringify(once.manifest)).toBe(snapshot);
  });

  it('rejects targets newer than latest known', () => {
    expect(() =>
      migrateManifest(fixture('valid-minimal/manifest.json'), { targetVersion: '99.0.0' })
    ).toThrow(/latest known/);
  });

  it('exposes empty migration list and v1.2.0 latest version', () => {
    expect(listMigrations()).toEqual([]);
    expect(LATEST_FORMAT_VERSION).toBe('1.2.0');
  });
});
