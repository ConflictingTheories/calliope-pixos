import { describe, it, expect } from 'vitest';
import { validateManifest, ISSUE_CODES } from '../src/validator.js';
import { validateSemantics, SEMANTIC_CODES } from '../src/semantic.js';
import { migrateManifest, LATEST_FORMAT_VERSION } from '../src/migrations/index.js';

function minimalManifest(overrides = {}) {
  return {
    format: 'spritz',
    formatVersion: '1.2.0',
    title: 'Test Zine',
    version: '1.0.0',
    initialZones: ['zone-1'],
    maps: ['zone-1'],
    ...overrides,
  };
}

function validPlayable(overrides = {}) {
  return {
    id: 'demo-game',
    title: 'Demo Game',
    description: 'A playable demo.',
    poster: 'assets/poster.png',
    playerVersion: '1.0.0',
    bundle: {
      uri: 'playables/demo-game.pxz',
      manifestHash: '9e107d9d',
    },
    dimensions: { width: 960, height: 540 },
    fallback: {
      title: 'Demo Game',
      body: 'This playable requires WebGL.',
      image: 'assets/fallback.png',
    },
    ...overrides,
  };
}

const ARCHIVE = ['assets/poster.png', 'assets/fallback.png', 'playables/demo-game.pxz'];

function codes(result) {
  return result.issues.map(i => i.code);
}

describe('playable embeds (format v1.1.0)', () => {
  it('accepts a manifest with a valid playable block', () => {
    const r = validateManifest(minimalManifest({ playables: [validPlayable()] }));
    expect(r.valid).toBe(true);
    expect(r.issues.filter(i => i.severity === 'error')).toEqual([]);
  });

  it('accepts a minimal playable (only required fields)', () => {
    const r = validateManifest(
      minimalManifest({
        playables: [
          {
            id: 'g1',
            title: 'G',
            playerVersion: '1.0.0',
            bundle: { uri: 'https://cdn.pixospritz.example/g.pxz', manifestHash: 'a'.repeat(64) },
          },
        ],
      })
    );
    expect(r.valid).toBe(true);
  });

  it('rejects a playable missing required fields', () => {
    const r = validateManifest(minimalManifest({ playables: [{ id: 'g1', title: 'G' }] }));
    expect(r.valid).toBe(false);
    expect(codes(r)).toContain(ISSUE_CODES.MISSING_REQUIRED);
    const paths = r.issues.map(i => i.path);
    expect(paths).toContain('playables[0].playerVersion');
    expect(paths).toContain('playables[0].bundle');
  });

  it('rejects a malformed playerVersion', () => {
    const r = validateManifest(
      minimalManifest({ playables: [validPlayable({ playerVersion: 'latest' })] })
    );
    expect(r.valid).toBe(false);
    expect(codes(r)).toContain(ISSUE_CODES.PATTERN_MISMATCH);
    expect(r.issues.map(i => i.path)).toContain('playables[0].playerVersion');
  });

  it('rejects a malformed manifestHash', () => {
    const r = validateManifest(
      minimalManifest({
        playables: [validPlayable({ bundle: { uri: 'g.pxz', manifestHash: 'zzz' } })],
      })
    );
    expect(r.valid).toBe(false);
    expect(codes(r)).toContain(ISSUE_CODES.PATTERN_MISMATCH);
  });

  it('rejects unknown fields inside a playable block', () => {
    const r = validateManifest(
      minimalManifest({ playables: [validPlayable({ cheatCode: true })] })
    );
    expect(r.valid).toBe(false);
    expect(codes(r)).toContain(ISSUE_CODES.ADDITIONAL_FORBIDDEN);
  });

  it('semantic: duplicate playable IDs are an error', () => {
    const r = validateSemantics(minimalManifest({ playables: [validPlayable(), validPlayable()] }));
    expect(r.valid).toBe(false);
    expect(codes(r)).toContain(SEMANTIC_CODES.DUPLICATE_ID);
  });

  it('semantic: unsafe playable paths are an error', () => {
    const r = validateSemantics(
      minimalManifest({ playables: [validPlayable({ poster: '../evil.png' })] })
    );
    expect(r.valid).toBe(false);
    expect(codes(r)).toContain(SEMANTIC_CODES.UNSAFE_PATH);
  });

  it('semantic: archive-relative bundle/poster paths must exist when an archive listing is given', () => {
    const r = validateSemantics(minimalManifest({ playables: [validPlayable()] }), {
      archiveFiles: ['assets/poster.png'], // bundle + fallback image missing
    });
    expect(r.valid).toBe(false);
    expect(codes(r).filter(c => c === SEMANTIC_CODES.MISSING_ASSET).length).toBe(2);
  });

  it('semantic: absolute https bundle URIs skip archive checks', () => {
    const r = validateSemantics(
      minimalManifest({
        playables: [
          validPlayable({
            poster: 'assets/poster.png',
            bundle: { uri: 'https://cdn.pixospritz.example/g.pxz', manifestHash: 'b'.repeat(64) },
            fallback: { title: 't' },
          }),
        ],
      }),
      { archiveFiles: ARCHIVE }
    );
    expect(r.valid).toBe(true);
  });
});

describe('playable compat: v1.2.0 clean break', () => {
  it('rejects pre-1.2.0 manifests with format-version-unsupported', () => {
    const old = minimalManifest({ formatVersion: '1.0.0' });
    delete old.playables;
    const r = validateManifest(old);
    expect(r.valid).toBe(false);
    expect(codes(r)).toContain('format-version-unsupported');
    expect(() => migrateManifest(old)).toThrow(/minimum supported/);
  });

  it('migration is an idempotent no-op for v1.2.0 manifests with playables', () => {
    const doc = minimalManifest({ formatVersion: '1.2.0', playables: [validPlayable()] });
    const { manifest, applied, from, to } = migrateManifest(doc);
    expect(from).toBe('1.2.0');
    expect(to).toBe(LATEST_FORMAT_VERSION);
    expect(applied).toEqual([]);
    expect(manifest.playables).toEqual([validPlayable()]);
    expect(validateManifest(manifest).valid).toBe(true);
    const twice = migrateManifest(manifest);
    expect(twice.applied).toEqual([]);
    expect(JSON.stringify(twice.manifest)).toBe(JSON.stringify(manifest));
  });
});
