import { describe, it, expect } from 'vitest';
import {
  validatePackManifest,
  planPackImport,
  summarizePack,
  isSafePackPath,
} from '../packManifest.js';
import { detectRootPrefix } from '../packLoader.js';

const manifest = () => ({
  format: 'pixopack',
  id: 'overgrown-ruins',
  name: 'Overgrown Ruins',
  version: '1.0.0',
  license: 'CC0-1.0',
  contents: {
    tilesets: [{ id: 'ruins', files: ['tilesets/ruins/tileset.json', 'textures/ruins.png'] }],
    sprites: [{ id: 'npc/warden', files: ['sprites/npc/warden.json'] }],
    templates: [{ id: 'ruin_courtyard', files: ['maps/ruin_courtyard/map.json'] }],
    ui: [{ id: 'teal-gold', files: ['textures/ui/panel.png'] }],
  },
});

describe('pixopack manifest', () => {
  it('accepts a valid manifest and rejects bad ones', () => {
    expect(validatePackManifest(manifest()).valid).toBe(true);
    const bad = manifest();
    bad.version = '1';
    bad.contents.tilesets[0].files = ['../evil.png'];
    const res = validatePackManifest(bad);
    expect(res.valid).toBe(false);
    expect(res.errors.join(' ')).toMatch(/semver/);
    expect(res.errors.join(' ')).toMatch(/unsafe/);
  });

  it('rejects traversal and absolute paths', () => {
    expect(isSafePackPath('textures/a.png')).toBe(true);
    expect(isSafePackPath('/etc/passwd')).toBe(false);
    expect(isSafePackPath('a/../b')).toBe(false);
  });

  it('plans writes, reports missing files, and patches the project manifest', () => {
    const m = manifest();
    const available = [
      'tilesets/ruins/tileset.json',
      'textures/ruins.png',
      'sprites/npc/warden.json',
      'maps/ruin_courtyard/map.json',
    ];
    const plan = planPackImport(m, available, []);
    expect(plan.writes).toHaveLength(4);
    expect(plan.missing).toEqual(['textures/ui/panel.png']);
    const patch = plan.manifestPatch({ tilesets: ['starter'], maps: ['main'] });
    expect(patch.tilesets).toEqual(['starter', 'ruins']);
    expect(patch.maps).toEqual(['main', 'ruin_courtyard']);
    expect(patch.sprites).toEqual(['npc/warden']);
  });

  it('handles conflicts via skip, overwrite, and rename', () => {
    const m = manifest();
    const available = ['textures/ruins.png', 'tilesets/ruins/tileset.json'];
    const existing = ['textures/ruins.png'];
    const sel = { tilesets: ['ruins'] };
    expect(planPackImport(m, available, existing, { selection: sel }).skipped).toEqual([
      'textures/ruins.png',
    ]);
    const over = planPackImport(m, available, existing, { selection: sel, conflict: 'overwrite' });
    expect(over.writes.find(w => w.from === 'textures/ruins.png').to).toBe('textures/ruins.png');
    const ren = planPackImport(m, available, existing, { selection: sel, conflict: 'rename' });
    expect(ren.writes.find(w => w.from === 'textures/ruins.png').to).toBe('textures/ruins_2.png');
  });

  it('summarizes categories and detects wrapped archive roots', () => {
    expect(summarizePack(manifest()).map(r => r.category)).toEqual([
      'tilesets',
      'sprites',
      'ui',
      'templates',
    ]);
    expect(detectRootPrefix(['pack.json'])).toBe('');
    expect(detectRootPrefix(['my-pack/pack.json', 'my-pack/a.png'])).toBe('my-pack/');
  });

  it('registers all 10 pack categories and rewrites JSON references on rename', async () => {
    const { rewriteRenamedJsonContent, PACK_CATEGORIES } = await import('../packManifest.js');
    expect(Object.keys(PACK_CATEGORIES)).toHaveLength(10);
    const full = {
      format: 'pixopack',
      id: 'full-kit',
      name: 'Full Kit',
      version: '1.0.0',
      license: 'CC0-1.0',
      contents: {
        audio: [{ id: 'theme', files: ['audio/theme.ogg'] }],
        overlays: [{ id: 'scarf', files: ['overlays/scarf.json'] }],
        scripts: [{ path: 'scripts/ai.pxs', files: ['scripts/ai.pxs'] }],
        vfx: [{ id: 'spark', files: ['vfx/spark.json'] }],
        cutscenes: [{ id: 'intro', files: ['cutscenes/intro.pxc'] }],
      },
    };
    const available = [
      'audio/theme.ogg',
      'overlays/scarf.json',
      'scripts/ai.pxs',
      'vfx/spark.json',
      'cutscenes/intro.pxc',
    ];
    const plan = planPackImport(full, available, ['audio/theme.ogg'], { conflict: 'rename' });
    expect(plan.pathMap['audio/theme.ogg']).toBe('audio/theme_2.ogg');
    const patch = plan.manifestPatch({});
    expect(patch.audio).toEqual(['theme_2']);
    expect(patch.overlays).toEqual(['scarf']);
    expect(patch.scripts).toEqual(['scripts/ai.pxs']);
    expect(patch.vfx).toEqual(['spark']);
    expect(patch.cutscenes).toEqual(['intro']);

    const rewritten = await rewriteRenamedJsonContent(
      'vfx/spark.json',
      JSON.stringify({ sound: 'audio/theme.ogg' }),
      plan.pathMap
    );
    expect(JSON.parse(rewritten).sound).toBe('audio/theme_2.ogg');
  });

  it('exports deterministic schema-valid .pxpack archives via packExporter', async () => {
    const { buildPixoPack, categorizeProjectPaths } = await import('../packExporter.js');
    const { loadPackFromBytes } = await import('../packLoader.js');
    const files = {
      'sprites/hero/sprite.json': JSON.stringify({ id: 'hero', texture: 'textures/hero.png' }),
      'textures/hero.png': new Uint8Array([137, 80, 78, 71]),
      'audio/theme.ogg': new Uint8Array([79, 103, 103, 83]),
    };
    const grouped = categorizeProjectPaths(Object.keys(files));
    expect(grouped.sprites.flatMap(item => item.files)).toContain('sprites/hero/sprite.json');
    expect(grouped.audio.flatMap(item => item.files)).toContain('audio/theme.ogg');

    const built = await buildPixoPack({
      meta: { id: 'hero-kit', name: 'Hero Kit', version: '1.0.0', license: 'CC0-1.0' },
      files,
    });
    expect(built.filename).toBe('hero-kit.pxpack');
    const loaded = await loadPackFromBytes(built.bytes, built.filename);
    expect(loaded.manifest.id).toBe('hero-kit');
    expect(loaded.files.has('sprites/hero/sprite.json')).toBe(true);
    expect(loaded.files.has('audio/theme.ogg')).toBe(true);
  });
});
