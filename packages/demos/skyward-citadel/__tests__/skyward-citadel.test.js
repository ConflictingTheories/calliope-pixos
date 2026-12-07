// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { validateManifest } from 'pixospritz-specs/validator';
import { validateSemantics } from 'pixospritz-specs/semantic';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const demoRoot = path.resolve(__dirname, '..');

describe('Skyward Citadel Action-Platformer Demo', () => {
  it('builds a spec-valid .pxz archive with 3D OBJ/GLB models, multi-action HD-2D sprites, combat, pickups, and NPC dialogue', async () => {
    const pxzPath = path.join(demoRoot, 'skyward-citadel.pxz');
    expect(fs.existsSync(pxzPath)).toBe(true);

    const zip = await JSZip.loadAsync(fs.readFileSync(pxzPath));
    const archiveFiles = Object.keys(zip.files).filter(k => !zip.files[k].dir);
    const manifest = JSON.parse(await zip.file('manifest.json').async('string'));

    expect(manifest.title).toBe('Skyward Citadel');
    expect(manifest.initialZones).toEqual(['sunlit_keep']);
    expect(manifest.maps).toEqual(['sunlit_keep', 'sky_spire']);
    expect(manifest.modes).toEqual(['platformer']);

    // Spec & semantic validation: zero errors
    const struct = validateManifest(manifest);
    expect((struct.issues || []).filter(i => i.severity === 'error')).toEqual([]);
    const sem = validateSemantics(manifest, { archiveFiles });
    const semIssues = Array.isArray(sem) ? sem : sem?.issues || [];
    expect(semIssues.filter(i => i.severity === 'error')).toEqual([]);

    // Real 3D models (.obj + .mtl + .glb + Textures/colormap.png) packaged
    expect(zip.file('models/coin-gold.obj')).not.toBeNull();
    expect(zip.file('models/coin-gold.mtl')).not.toBeNull();
    expect(zip.file('models/Textures/colormap.png')).not.toBeNull();
    expect(zip.file('models/character-female-a.glb')).not.toBeNull();

    // Hero sprite has linked multi-action animations + PixoScript declaration
    const hero = JSON.parse(await zip.file('sprites/hero.json').async('string'));
    expect(hero.tileSize).toEqual([96, 128]);
    for (const action of ['idle', 'walk', 'run', 'jump', 'attack', 'interact', 'pickup']) {
      expect(hero.animations[action]).toBeDefined();
    }
    const heroPxs = await zip.file('scripts/sprites/hero.pxs').async('string');
    expect(heroPxs).toContain('SPRITE_DECLARATIONS["hero"]');

    // Platformer mode implements walk, run, jump, attack, pickup, and NPC talk
    const updatePxs = await zip.file('modes/platformer/update.pxs').async('string');
    expect(updatePxs).toContain("is_action_held('sprint')");
    expect(updatePxs).toContain("is_action_pressed('jump')");
    expect(updatePxs).toContain("is_action_pressed('attack')");
    expect(updatePxs).toContain("is_action_pressed('interact')");
    expect(updatePxs).toContain('sprite/lyra_talk');
  });
});
