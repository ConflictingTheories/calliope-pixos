import { describe, expect, it } from 'vitest';
import {
  isSafeAvatarAssetPath,
  validateAvatarBundle,
  checkByocCompatibility,
  projectAvatarForWorld,
  commitWorldSaveToAvatar,
} from '../src/byoc.js';

const dndAvatar = {
  specVersion: '1.0.0',
  id: 'aria-lantern',
  name: 'Aria',
  persona: 'Lantern Knight',
  rigProfile: { id: 'hd2d_96x128_8dir', cellSize: [96, 128] },
  portrait: 'assets/portrait.png',
  progression: {
    level: 12,
    exp: 4200,
    titles: ['Spire Walker'],
    worldsVisited: ['aether/emberfall'],
  },
  appearance: {
    layers: [
      { slot: 'body', src: 'assets/body.png' },
      { slot: 'outfit', src: 'assets/outfit.png', tint: '#4ecdc4' },
    ],
  },
  wardrobe: [
    {
      id: 'ember_cloak',
      name: 'Ember Cloak',
      slot: 'back',
      src: 'assets/earned/ember_cloak.png',
      originUniverse: 'aether',
      originWorld: 'emberfall',
      shareable: true,
    },
  ],
  items: [
    {
      id: 'sunblade',
      name: 'Sunblade',
      category: 'weapon',
      originUniverse: 'aether',
      originWorld: 'emberfall',
      shareable: true,
      tags: ['fantasy'],
    },
    {
      id: 'plasma_rifle',
      name: 'Plasma Rifle',
      category: 'weapon',
      originUniverse: 'neon-sector',
      originWorld: 'cyber-hub',
      shareable: true,
      tags: ['scifi'],
    },
    {
      id: 'spire_key',
      name: 'Spire Key',
      category: 'key',
      originUniverse: 'aether',
      originWorld: 'emberfall',
      shareable: false,
    },
  ],
  skills: [
    {
      id: 'lantern_flare',
      name: 'Lantern Flare',
      originUniverse: 'aether',
      originWorld: 'emberfall',
      shareable: true,
    },
    {
      id: 'orbital_beam',
      name: 'Orbital Beam',
      originUniverse: 'neon-sector',
      originWorld: 'cyber-hub',
      shareable: true,
    },
  ],
  traits: { archetype: 'explorer' },
  saves: {},
};

describe('Universal Avatar (.pxa) & BYOC Policy Ecosystem', () => {
  it('blocks directory traversal and URI schemes in asset paths', () => {
    expect(isSafeAvatarAssetPath('assets/body.png')).toBe(true);
    expect(isSafeAvatarAssetPath('../secret.png')).toBe(false);
    expect(isSafeAvatarAssetPath('/etc/passwd')).toBe(false);
    expect(isSafeAvatarAssetPath('javascript:alert(1)')).toBe(false);
  });

  it('validates archive files including wardrobe assets', () => {
    const ok = validateAvatarBundle(dndAvatar, {
      archiveFiles: [
        'avatar.json',
        'assets/portrait.png',
        'assets/body.png',
        'assets/outfit.png',
        'assets/earned/ember_cloak.png',
      ],
    });
    expect(ok.valid).toBe(true);

    const missing = validateAvatarBundle(dndAvatar, {
      archiveFiles: ['avatar.json', 'assets/body.png'],
    });
    expect(missing.valid).toBe(false);
    expect(missing.issues.some(i => i.code === 'missing-asset')).toBe(true);
  });

  it('enforces base-only policy (level-1 character, no foreign items or skills)', () => {
    const strictGame = {
      id: 'new-rpg',
      universe: { id: 'verdant' },
      byoc: {
        enabled: true,
        policy: 'base-only',
        allowedRigProfiles: ['hd2d_96x128_8dir'],
        defaultStats: { hp: 100, atk: 12 },
      },
    };
    const compat = checkByocCompatibility(dndAvatar, strictGame);
    expect(compat.compatible).toBe(true);
    expect(compat.mode).toBe('visual-only');

    const proj = projectAvatarForWorld(dndAvatar, strictGame);
    expect(proj.level).toBe(1);
    expect(proj.inventory).toHaveLength(0);
    expect(proj.skills).toHaveLength(0);
    expect(proj.deniedItems).toHaveLength(3);
    expect(proj.deniedSkills).toHaveLength(2);
    expect(proj.wardrobe).toHaveLength(1);
  });

  it('enforces universe policy (allows same-universe shareable gear/skills, blocks foreign universes and quest-bound items)', () => {
    const sequelGame = {
      id: 'episode-2',
      universe: { id: 'aether' },
      byoc: {
        enabled: true,
        policy: 'universe',
        levelCap: 10,
      },
    };
    const proj = projectAvatarForWorld(dndAvatar, sequelGame);
    expect(proj.level).toBe(10); // capped from global level 12
    expect(proj.inventory.map(i => i.id)).toEqual(['sunblade']);
    expect(proj.deniedItems.map(i => i.id)).toEqual(['plasma_rifle', 'spire_key']);
    expect(proj.skills.map(s => s.id)).toEqual(['lantern_flare']);
    expect(proj.deniedSkills.map(s => s.id)).toEqual(['orbital_beam']);
  });

  it('enforces unrestricted sandbox policy (anything goes across all universes, except shareable:false)', () => {
    const chaosArena = {
      id: 'party-arena',
      universe: { id: 'chaos-hub' },
      byoc: {
        enabled: true,
        policy: 'unrestricted',
      },
    };
    const proj = projectAvatarForWorld(dndAvatar, chaosArena);
    expect(proj.level).toBe(12);
    expect(proj.inventory.map(i => i.id)).toEqual(['sunblade', 'plasma_rifle']);
    expect(proj.deniedItems.map(i => i.id)).toEqual(['spire_key']);
    expect(proj.skills.map(s => s.id)).toEqual(['lantern_flare', 'orbital_beam']);
  });

  it('commits world saves and harvests only shareable:true items, wardrobe, and skills', () => {
    const manifest = { id: 'sanctum', universe: { id: 'verdant' }, byoc: { enabled: true } };
    const updated = commitWorldSaveToAvatar(
      dndAvatar,
      manifest,
      {
        level: 14,
        expGained: 800,
        stats: { hp: 180 },
        flags: { boss_cleared: true },
        earnedWardrobe: [
          {
            id: 'rose_crown',
            slot: 'hat',
            src: 'assets/earned/rose_crown.png',
            shareable: true,
          },
        ],
        earnedItems: [
          { id: 'petal_staff', name: 'Petal Staff', shareable: true },
          { id: 'local_dungeon_key', name: 'Dungeon Key', shareable: false },
        ],
        earnedSkills: [{ id: 'bloom_wave', name: 'Bloom Wave', shareable: true }],
      },
      { timestamp: '2026-12-08T16:45:00.000Z' }
    );

    expect(updated.progression.level).toBe(14);
    expect(updated.progression.exp).toBe(5000);
    expect(updated.progression.worldsVisited).toContain('verdant/sanctum');
    expect(updated.saves['verdant/sanctum'].flags.boss_cleared).toBe(true);
    expect(updated.wardrobe.some(w => w.id === 'rose_crown')).toBe(true);
    expect(updated.items.some(i => i.id === 'petal_staff')).toBe(true);
    expect(updated.items.some(i => i.id === 'local_dungeon_key')).toBe(false);
    expect(updated.skills.some(s => s.id === 'bloom_wave')).toBe(true);
  });
});
