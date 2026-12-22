// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createEnv } from 'pixoscript';
import { runPreflightValidation } from '../../../packages/editor/src/core/validation/preflightValidator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const demoRoot = path.resolve(__dirname, '..');

describe('Emberfall Haven Flagship Vertical Slice', () => {
  it('passes preflight validation (0 errors, 0 warnings, ARM budgets) and exercises Milestone 1 & 2 features with official Kenney CC0 assets', async () => {
    const pxzPath = path.join(demoRoot, 'emberfall-haven.pxz');
    expect(fs.existsSync(pxzPath)).toBe(true);

    const zip = await JSZip.loadAsync(fs.readFileSync(pxzPath));
    const preflight = await runPreflightValidation(zip);
    expect(preflight.valid).toBe(true);
    expect(preflight.errors).toBe(0);
    expect(preflight.warnings).toBe(0);
    expect(preflight.stats.oversizedTextures).toBe(0);

    const manifest = JSON.parse(await zip.file('manifest.json').async('string'));
    expect(manifest.title).toBe('Emberfall Haven: The Lantern Spire');
    expect(manifest.initialZones).toEqual(['lantern_square']);
    expect(manifest.maps).toEqual(['lantern_square', 'clockwork_bridge', 'obsidian_sanctum']);

    // Official Kenney 3D kits with kit-isolated colormaps + rigged GLB characters
    for (const rel of [
      'models/windmill.obj',
      'models/fountain-round-detail.obj',
      'models/castle-tower-hexagon-roof.obj',
      'models/dungeon-column.obj',
      'models/character-female-a.glb',
      'models/character-male-b.glb',
      'models/Textures/fantasy_town_colormap.png',
      'models/Textures/castle_colormap.png',
      'models/Textures/dungeon_colormap.png',
      'textures/ui/panel_border.png',
    ]) {
      expect(zip.file(rel), `Missing official asset ${rel}`).not.toBeNull();
    }

    // Official Kenney studio OGG audio stems & SFX
    for (const rel of [
      'audio/music/haven_base.ogg',
      'audio/music/haven_tension.ogg',
      'audio/music/sanctum_boss.ogg',
      'audio/sfx/pickup.ogg',
      'audio/sfx/chime.ogg',
    ]) {
      expect(zip.file(rel), `Missing official audio ${rel}`).not.toBeNull();
    }

    // Milestone 1 data-driven schema, localization, and federated universe
    expect(zip.file('data/character-schema.json')).not.toBeNull();
    expect(zip.file('data/characters.json')).not.toBeNull();
    expect(zip.file('locales/en.json')).not.toBeNull();
    expect(zip.file('locales/fr.json')).not.toBeNull();
    const universe = JSON.parse(await zip.file('universe.json').async('string'));
    expect(universe.universeId).toBe('pixospritz-festival');

    // Federated pxz:// portal declared in obsidian_sanctum
    const sanctumMap = JSON.parse(await zip.file('maps/obsidian_sanctum/map.json').async('string'));
    expect(
      sanctumMap.portals.some(
        p => p.targetUri === 'pxz://pixospritz-festival/verdant-sanctum#sunlit_terrace'
      )
    ).toBe(true);

    // Every .pxs script parses cleanly in PixoScript
    const env = createEnv();
    const pxsFiles = Object.keys(zip.files).filter(n => !zip.files[n].dir && n.endsWith('.pxs'));
    expect(pxsFiles.length).toBeGreaterThanOrEqual(20);
    for (const p of pxsFiles) {
      const code = await zip.file(p).async('string');
      expect(() => env.parse(code), `Parse error in ${p}`).not.toThrow();
    }

    // SpritzCut @mode live cutscene directives
    const opening = await zip.file('cutscenes/haven_opening.pxc').async('string');
    expect(opening).toContain('@mode live');
    expect(opening).toContain('@camera');
    expect(opening).toContain('@bubble');
  });
});
