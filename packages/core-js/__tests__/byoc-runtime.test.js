import { describe, expect, it } from 'vitest';
import AvatarBundleManager from '../src/engine/core/character/AvatarBundleManager.js';
import {
  buildAvatarDocumentFromSheet,
  exportAvatarArchive,
} from '../../editor/src/tools/character-builder/exportAvatarBundle.js';

describe('AvatarBundleManager (.pxa runtime round-trip)', () => {
  it('exports, loads, projects, commits earned shareable loot, and re-exports deterministically', async () => {
    const doc = buildAvatarDocumentFromSheet(
      {
        id: 'kestrel',
        name: 'Kestrel',
        level: 3,
        exp: 250,
        portraitSrc: 'assets/portrait.png',
        rigProfile: { id: 'hd2d_96x128_8dir', cellSize: [96, 128] },
        appearance: {
          layers: [{ slot: 'body', src: 'assets/body.png' }],
        },
      },
      { persona: 'Wandering Bard' }
    );

    const pngStub = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const initialBytes = await exportAvatarArchive(doc, {
      'assets/portrait.png': pngStub,
      'assets/body.png': pngStub,
    });

    const mgr = new AvatarBundleManager();
    const loaded = await mgr.loadFromBytes(initialBytes);
    expect(loaded.validation.valid).toBe(true);
    expect(loaded.assetCount).toBe(2);

    const gameManifest = {
      id: 'emberfall-haven',
      universe: { id: 'aether' },
      byoc: { enabled: true, policy: 'universe' },
    };
    const projected = mgr.projectForGame(gameManifest);
    expect(projected.compatible).toBe(true);
    expect(projected.character.name).toBe('Kestrel');
    expect(projected.character.level).toBe(3);

    // Earn a shareable cloak + local asset in-game and commit back to .pxa
    mgr.commitSave(
      gameManifest,
      {
        level: 4,
        expGained: 300,
        earnedWardrobe: [
          {
            id: 'lantern_cloak',
            slot: 'back',
            src: 'assets/earned/lantern_cloak.png',
            shareable: true,
          },
        ],
        earnedSkills: [{ id: 'song_of_embers', name: 'Song of Embers', shareable: true }],
      },
      {
        timestamp: '2026-12-08T16:50:00.000Z',
        earnedAssets: { 'assets/earned/lantern_cloak.png': pngStub },
      }
    );

    const outA = await mgr.exportToBytes();
    const outB = await mgr.exportToBytes();
    expect(outA).toEqual(outB);

    // Reload the updated .pxa in a brand-new sandbox game
    const mgr2 = new AvatarBundleManager();
    await mgr2.loadFromBytes(outA);
    const sandboxProj = mgr2.projectForGame({
      id: 'chaos-brawl',
      universe: { id: 'other-universe' },
      byoc: { enabled: true, policy: 'unrestricted' },
    });
    expect(sandboxProj.compatible).toBe(true);
    expect(sandboxProj.character.level).toBe(4);
    expect(sandboxProj.character.wardrobe.map(w => w.id)).toContain('lantern_cloak');
    expect(sandboxProj.character.skills.map(s => s.id)).toContain('song_of_embers');
  });
});
