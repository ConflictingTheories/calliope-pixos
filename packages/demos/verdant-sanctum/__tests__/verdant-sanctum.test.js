// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const demoRoot = path.resolve(__dirname, '..');

describe('Verdant Sanctum Flagship Showcase', () => {
  it('builds a valid pixozine archive with multi-zone maps, upgraded tileset, 4-dir sprites, portraits, and tactical scripts', async () => {
    const pxzPath = path.join(demoRoot, 'verdant-sanctum.pxz');
    expect(fs.existsSync(pxzPath)).toBe(true);

    const zip = await JSZip.loadAsync(fs.readFileSync(pxzPath));
    const manifest = JSON.parse(await zip.file('manifest.json').async('string'));

    expect(manifest.title).toBe('Verdant Sanctum');
    expect(manifest.initialZones).toEqual(['sunlit_terrace']);
    expect(manifest.maps).toEqual(['sunlit_terrace', 'whispering_grotto', 'rosewood_bastion']);
    expect(manifest.theme?.panelBorder).toBe('#4ade80');
    expect(manifest.theme?.accentColor).toBe('#f5c451');

    const tileset = JSON.parse(await zip.file('tilesets/garden/tileset.json').async('string'));
    expect(tileset.sideTextures.GRASS).toBe('MOSS_CLIFF');
    expect(tileset.sideTextures.MARBLE_PLAZA).toBe('ROSEWOOD_WALL');
    expect(tileset.animations.KOI_WATER_1.frames.length).toBe(4);
    expect(tileset.emissive.LANTERN_1).toBe(1);
    expect(tileset.tileLights.LANTERN_1.range).toBeGreaterThan(0);
    expect(tileset.tileEmitters.FOUNTAIN_1.preset).toBe('fountain');

    const aurelia = JSON.parse(await zip.file('sprites/aurelia.json').async('string'));
    expect(Object.keys(aurelia.directions)).toEqual(['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE']);
    expect(aurelia.animations.walk.frames.length).toBe(4);
    expect(aurelia.portraitSrc).toBe('portraits/aurelia.png');
    expect(zip.file('textures/portraits/aurelia.png')).not.toBeNull();

    const terraceMap = JSON.parse(await zip.file('maps/sunlit_terrace/map.json').async('string'));
    expect(terraceMap.atmosphere?.sunIntensity).toBeGreaterThan(1);
    expect(Array.isArray(terraceMap.emitters)).toBe(true);

    const tacticsUpdate = await zip.file('modes/tactics/update.pxs').async('string');
    expect(tacticsUpdate).toContain('consume_clicked_tile');
    expect(tacticsUpdate).toContain('get_hovered_tile');
  });
});
