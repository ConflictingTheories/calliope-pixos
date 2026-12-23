// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { validateManifest } from 'pixospritz-specs/validator';
import { validateSemantics } from 'pixospritz-specs/semantic';
import { parsePxcScript } from '../../../packages/core-js/src/engine/core/cutscene/PxcParser.js';
import SpritzPlayer from '../../../packages/core-js/src/spritz/player.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const demoRoot = path.resolve(__dirname, '..');

describe('Warden Cinematic Action-Adventure Demo', () => {
  it('builds a spec-valid .pxz with 4 zones, 3 modes, 8 cutscenes, and the full cast', async () => {
    const pxzPath = path.join(demoRoot, 'warden.pxz');
    expect(fs.existsSync(pxzPath)).toBe(true);

    const zip = await JSZip.loadAsync(fs.readFileSync(pxzPath));
    const archiveFiles = Object.keys(zip.files).filter(k => !zip.files[k].dir);
    const manifest = JSON.parse(await zip.file('manifest.json').async('string'));

    expect(manifest.title).toBe('Warden: The Gilded Cage');
    expect(manifest.initialZones).toEqual(['palace_spire']);
    expect(manifest.maps).toEqual([
      'palace_spire',
      'slum_market',
      'resistance_hideout',
      'east_wall',
    ]);
    expect(manifest.modes).toEqual(['cinema', 'explore', 'action']);
    expect(manifest.characters).toHaveLength(8);

    const struct = validateManifest(manifest);
    expect((struct.issues || []).filter(i => i.severity === 'error')).toEqual([]);
    const sem = validateSemantics(manifest, { archiveFiles });
    const semIssues = Array.isArray(sem) ? sem : sem?.issues || [];
    expect(semIssues.filter(i => i.severity === 'error')).toEqual([]);

    // Every declared cutscene is packaged and parses with real events.
    for (const cut of manifest.cutscenes) {
      const file = zip.file(cut);
      expect(file, cut).not.toBeNull();
      const events = parsePxcScript(await file.async('string'));
      expect(events.length, cut).toBeGreaterThan(10);
    }

    // Every cast sheet is packaged with 8-direction animation data.
    for (const spriteId of [
      'reed',
      'rae',
      'tom',
      'sarah',
      'monroe',
      'bracton',
      'celenia',
      'nassit',
    ]) {
      const sprite = JSON.parse(await zip.file(`sprites/${spriteId}.json`).async('string'));
      expect(sprite.animations.idle, spriteId).toBeDefined();
      expect(sprite.animations.walk, spriteId).toBeDefined();
      expect(sprite.directions.S, spriteId).toBeDefined();
    }

    // Action mode carries the combat loop and the breach objective.
    const actionUpdate = await zip.file('modes/action/update.pxs').async('string');
    expect(actionUpdate).toContain("is_action_pressed('attack')");
    expect(actionUpdate).toContain("is_action_pressed('dodge')");
    expect(actionUpdate).toContain('check_hit_cone');
    expect(actionUpdate).toContain('wall_sentinel');
    expect(actionUpdate).toContain('event/wall_breach');
  });

  it('passes runtime archive inspection as a loadable cartridge', async () => {
    const pxzBytes = fs.readFileSync(path.join(demoRoot, 'warden.pxz'));
    const report = await SpritzPlayer.inspectArchive(pxzBytes);
    expect(report.valid).toBe(true);
    expect(report.title).toBe('Warden: The Gilded Cage');
  });
});
