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
});
