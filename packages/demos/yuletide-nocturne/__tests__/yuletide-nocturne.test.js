// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { validateManifest } from '../../../specs/src/validator.js';
import { migrateManifest } from '../../../specs/src/migrations/index.js';
import { validateAvatarBundle } from '../../../specs/src/byoc.js';
import AvatarBundleManager from '../../../core-js/src/engine/core/character/AvatarBundleManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const demoRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(demoRoot, '..', '..', '..');

describe('Yuletide Nocturne: The Stolen Solstice Showcase Demo', () => {
  it('builds a valid .pxz archive with all 4 winter zones, tilesets, 4-dir sprites, portraits, models, audio, clues, sleigh, and cutscenes', async () => {
    const pxzPath = path.join(demoRoot, 'yuletide-nocturne.pxz');
    expect(fs.existsSync(pxzPath)).toBe(true);

    const zip = await JSZip.loadAsync(fs.readFileSync(pxzPath));
    const rawManifest = JSON.parse(await zip.file('manifest.json').async('string'));
    const migrated = migrateManifest(rawManifest);
    const validation = validateManifest(migrated.manifest);
    expect(validation.valid).toBe(true);

    expect(rawManifest.title).toBe('Yuletide Nocturne: The Stolen Solstice');
    expect(rawManifest.initialZones).toEqual(['north_pole_square']);
    expect(rawManifest.maps).toEqual([
      'north_pole_square',
      'santas_workshop',
      'frostfang_approach',
      'sasquatch_lair',
    ]);
    expect(rawManifest.byoc?.enabled).toBe(true);
    expect(rawManifest.byoc?.allowCrossWorldWardrobe).toBe(true);
    expect(rawManifest.byoc?.allowCrossWorldItems).toBe(true);

    // Winter JRPG tileset with animations, emissives, and 3D cliff sideTextures
    const tileset = JSON.parse(await zip.file('tilesets/yuletide/tileset.json').async('string'));
    expect(tileset.sideTextures.SNOW_DRIFT).toBe('FROST_CLIFF');
    expect(tileset.sideTextures.WORKSHOP_PARQUET).toBe('TIMBER_WALL');
    expect(tileset.sideTextures.ICE_CAVERN_FLOOR).toBe('ICE_CAVERN_WALL');
    expect(tileset.animations.AURORA_WATER_1.frames.length).toBe(4);
    expect(tileset.animations.HEARTH_FIRE_1.frames.length).toBe(4);
    expect(tileset.animations.CANDY_LANTERN_1.frames.length).toBe(4);
    expect(tileset.animations.ICE_CRYSTAL_1.frames.length).toBe(4);
    expect(tileset.emissive.CANDY_LANTERN_1).toBe(1);
    expect(tileset.tileLights.HEARTH_FIRE_1.radius).toBeGreaterThan(0);

    // All 4 core areas exist with distinct atmospheres & 3D holiday models
    for (const zoneId of [
      'north_pole_square',
      'santas_workshop',
      'frostfang_approach',
      'sasquatch_lair',
    ]) {
      const mapEntry = zip.file(`maps/${zoneId}/map.json`);
      expect(mapEntry).not.toBeNull();
      const mapJson = JSON.parse(await mapEntry.async('string'));
      expect(mapJson.atmosphere).toBeTruthy();
      expect(Array.isArray(mapJson.objects) && mapJson.objects.length > 0).toBe(true);
    }

    // Characters (4-dir sprites & gothic holly portraits)
    for (const charId of [
      'noel',
      'jingle',
      'pip',
      'nutcracker_guard',
      'santa_claus',
      'sasquatch',
    ]) {
      const spriteCfg = JSON.parse(await zip.file(`sprites/${charId}.json`).async('string'));
      expect(Object.keys(spriteCfg.directions)).toEqual([
        'S',
        'SW',
        'W',
        'NW',
        'N',
        'NE',
        'E',
        'SE',
      ]);
      expect(zip.file(`textures/sprites/${charId}.png`)).not.toBeNull();
      expect(zip.file(`textures/portraits/${charId}.png`)).not.toBeNull();
    }

    // Modular .pxa reward overlay sheets (Elf costume + Christmas Wish)
    expect(zip.file('textures/sprites/overlays/outfit/outfit_elf.png')).not.toBeNull();
    expect(zip.file('textures/sprites/overlays/hat/hat_elf.png')).not.toBeNull();
    expect(zip.file('textures/sprites/overlays/weapon/weapon_christmas_wish.png')).not.toBeNull();
    expect(zip.file('textures/sprites/overlays/aura/aura_christmas_wish.png')).not.toBeNull();

    // Storyline cutscenes & triggers
    for (const pxc of [
      'cutscenes/yuletide_opening.pxc',
      'cutscenes/clue_deduction.pxc',
      'cutscenes/sleigh_flight.pxc',
      'cutscenes/sasquatch_confrontation.pxc',
      'cutscenes/first_gift_ceremony.pxc',
    ]) {
      expect(zip.file(pxc)).not.toBeNull();
    }

    // Adventure mode setup defines the Elf costume layer equipper & .pxa prize committer
    const setupScript = await zip.file('modes/adventure/setup.pxs').async('string');
    expect(setupScript).toContain('christmas_wish');
    expect(setupScript).toContain('elf_tunic');
    expect(setupScript).toContain('elf_hat');
    expect(setupScript).toContain('outfit_elf.png');
    expect(setupScript).toContain('hat_elf.png');
    expect(setupScript).toContain('commit_byoc_save');

    // First Gift ceremony awards Christmas Wish + Elf Costume and commits + exports .pxa
    const santaWorkshopScript = await zip
      .file('triggers/sprite/santa_workshop_talk.pxs')
      .async('string');
    expect(santaWorkshopScript).toContain('yule_apply_elf_costume');
    expect(santaWorkshopScript).toContain('yule_commit_pxa_prizes');
    expect(santaWorkshopScript).toContain('export_byoc_avatar');

    // Wardrobe mirror allows switching into and out of the Elf Costume in-game
    const wardrobeScript = await zip.file('triggers/sprite/wardrobe_mirror.pxs').async('string');
    expect(wardrobeScript).toContain('yule_apply_elf_costume');
    expect(wardrobeScript).toContain('export_byoc_avatar');
  });

  it('commits the Christmas Wish item & Elf costume into a portable .pxa avatar and projects them into other compatible PixoSpritz games', async () => {
    const pxzPath = path.join(demoRoot, 'yuletide-nocturne.pxz');
    const yuleZip = await JSZip.loadAsync(fs.readFileSync(pxzPath));
    const yuleManifest = JSON.parse(await yuleZip.file('manifest.json').async('string'));

    // Load an existing .pxa avatar (Lyra Dawnstrider)
    const samplePxaPath = path.join(
      repoRoot,
      'packages',
      'demos',
      'avatars',
      'lyra-dawnstrider.pxa'
    );
    expect(fs.existsSync(samplePxaPath)).toBe(true);

    const mgr = new AvatarBundleManager();
    const loaded = await mgr.loadFromBytes(fs.readFileSync(samplePxaPath));
    expect(loaded.validation.valid).toBe(true);

    // Harvest the real PNG overlay bytes from yuletide-nocturne.pxz (as commit_byoc_save does)
    const earnedAssets = {};
    for (const p of [
      'textures/sprites/overlays/outfit/outfit_elf.png',
      'textures/sprites/overlays/hat/hat_elf.png',
      'textures/sprites/overlays/weapon/weapon_christmas_wish.png',
      'textures/sprites/overlays/aura/aura_christmas_wish.png',
    ]) {
      earnedAssets[p] = await yuleZip.file(p).async('uint8array');
    }

    // Commit the First Gift of Christmas rewards to the .pxa avatar
    mgr.commitSave(
      { ...yuleManifest, id: 'yuletide-nocturne', universe: { id: 'pixospritz-festival' } },
      {
        flags: { santa_rescued: true, first_gift_received: true, elf_costume_unlocked: true },
        earnedItems: [
          {
            id: 'christmas_wish',
            name: 'Christmas Wish',
            description: 'The First Gift of Christmas, presented by Santa Claus.',
            category: 'relic',
            qty: 1,
            shareable: true,
            visualLayer: {
              slot: 'weapon',
              src: 'textures/sprites/overlays/weapon/weapon_christmas_wish.png',
              zIndex: 70,
            },
          },
        ],
        earnedWardrobe: [
          {
            id: 'elf_tunic',
            name: 'North Pole Elf Tunic',
            slot: 'outfit',
            src: 'textures/sprites/overlays/outfit/outfit_elf.png',
            zIndex: 40,
            shareable: true,
          },
          {
            id: 'elf_hat',
            name: 'Jingle-Bell Elf Cap',
            slot: 'hat',
            src: 'textures/sprites/overlays/hat/hat_elf.png',
            zIndex: 60,
            shareable: true,
          },
          {
            id: 'christmas_wish_aura',
            name: 'Christmas Wish Starlight Aura',
            slot: 'aura',
            src: 'textures/sprites/overlays/aura/aura_christmas_wish.png',
            zIndex: 5,
            shareable: true,
          },
        ],
      },
      {
        timestamp: '2026-12-25T00:00:00.000Z',
        earnedAssets,
      }
    );

    // Export deterministic .pxa binary and re-import to verify full round-trip validity
    const outA = await mgr.exportToBytes();
    const outB = await mgr.exportToBytes();
    expect(outA).toEqual(outB);

    const reimported = new AvatarBundleManager();
    const reloaded = await reimported.loadFromBytes(outA);
    expect(reloaded.validation.valid).toBe(true);

    const exportedZip = await JSZip.loadAsync(outA);
    const archiveFiles = new Set(Object.keys(exportedZip.files));
    const bundleCheck = validateAvatarBundle(reimported.avatarDoc, { archiveFiles });
    expect(bundleCheck.valid).toBe(true);

    // Verify Christmas Wish & Elf costume are persisted in the .pxa
    expect(reimported.avatarDoc.items.some(i => i.id === 'christmas_wish')).toBe(true);
    expect(reimported.avatarDoc.wardrobe.some(w => w.id === 'elf_tunic')).toBe(true);
    expect(reimported.avatarDoc.wardrobe.some(w => w.id === 'elf_hat')).toBe(true);

    // Project this .pxa into ANOTHER game that allows cross-world items & wardrobe (Emberfall Haven)
    const emberfallManifest = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, 'packages', 'demos', 'emberfall-haven', 'manifest.json'),
        'utf8'
      )
    );
    const projected = reimported.projectForGame({
      ...emberfallManifest,
      id: 'emberfall-haven',
      universe: { id: 'pixospritz-festival' },
    });

    expect(projected.compatible).toBe(true);
    expect(projected.character.inventory.some(i => i.id === 'christmas_wish')).toBe(true);
    expect(projected.character.wardrobe.some(w => w.id === 'elf_tunic')).toBe(true);
    expect(projected.character.wardrobe.some(w => w.id === 'elf_hat')).toBe(true);
  });
});
