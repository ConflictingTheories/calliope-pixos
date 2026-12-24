// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { validateManifest } from 'pixospritz-specs/validator';
import { validateSemantics } from 'pixospritz-specs/semantic';
import { parsePxcScript } from '../../../packages/core-js/src/engine/core/cutscene/PxcParser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const demoRoot = path.resolve(__dirname, '..');

describe('Moonlit Conservatory Exemplar Demo', () => {
  it('builds a spec-valid .pxz with shadows, postProcessing, HUD, trophies, BYOC, and valid cutscenes', async () => {
    const pxzPath = path.join(demoRoot, 'moonlit-conservatory-vn.pxz');
    expect(fs.existsSync(pxzPath)).toBe(true);

    const zip = await JSZip.loadAsync(fs.readFileSync(pxzPath));
    const archiveFiles = Object.keys(zip.files).filter(k => !zip.files[k].dir);
    const manifest = JSON.parse(await zip.file('manifest.json').async('string'));

    expect(manifest.id).toBe('moonlit-conservatory-vn');
    expect(manifest.shadows?.enabled).toBe(true);
    expect(manifest.postProcessing?.bloom?.enabled).toBe(true);
    expect(manifest.hud?.showControlsHint).toBe(true);
    expect(manifest.byoc?.enabled).toBe(true);
    expect(Array.isArray(manifest.trophies) && manifest.trophies.length).toBeGreaterThanOrEqual(3);

    const struct = validateManifest(manifest);
    expect((struct.issues || []).filter(i => i.severity === 'error')).toEqual([]);
    const sem = validateSemantics(manifest, { archiveFiles });
    const semIssues = Array.isArray(sem) ? sem : sem?.issues || [];
    expect(semIssues.filter(i => i.severity === 'error')).toEqual([]);

    for (const cut of manifest.cutscenes || []) {
      const file = zip.file(cut);
      expect(file, cut).not.toBeNull();
      const events = parsePxcScript(await file.async('string'));
      expect(events.length, cut).toBeGreaterThan(3);
    }
  });
});
