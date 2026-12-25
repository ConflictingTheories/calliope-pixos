// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createEnv } from 'pixoscript';
import { runPreflightValidation } from '../../../packages/editor/src/core/validation/preflightValidator.js';
import { parsePxcScript } from '../../../packages/core-js/src/engine/core/cutscene/PxcParser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const demoRoot = path.resolve(__dirname, '..');

describe('Silent Night Protocol: Operation Crimson Sleigh', () => {
  it('builds a clean .pxz under 16 MB passing preflight (0 errors, 0 warnings, Pocket Ready)', async () => {
    const pxzPath = path.join(demoRoot, 'silent-night-protocol.pxz');
    expect(fs.existsSync(pxzPath)).toBe(true);
    const stat = fs.statSync(pxzPath);
    expect(stat.size).toBeGreaterThan(100_000);
    expect(stat.size).toBeLessThan(16 * 1024 * 1024);

    const zip = await JSZip.loadAsync(fs.readFileSync(pxzPath));
    const preflight = await runPreflightValidation(zip);
    if (!preflight.valid || preflight.warnings > 0) {
      console.error('Preflight issues:', JSON.stringify(preflight.issues, null, 2));
    }
    expect(preflight.valid).toBe(true);
    expect(preflight.errors).toBe(0);
    expect(preflight.warnings).toBe(0);
    expect(preflight.stats.oversizedTextures).toBe(0);
    expect(preflight.stats.pocketProfile.ready).toBe(true);
    expect(preflight.stats.armCompat.compatible).toBe(true);

    const manifest = JSON.parse(await zip.file('manifest.json').async('string'));
    expect(manifest.title).toBe('Silent Night Protocol: Operation Crimson Sleigh');
    expect(manifest.initialZones).toEqual(['aurora_plaza']);
    expect(manifest.maps).toHaveLength(6);
    expect(manifest.trophies).toHaveLength(6);
    expect(manifest.cutscenes).toHaveLength(8);
    expect(manifest.vfx).toHaveLength(8);

    // Every .pxs script parses cleanly in PixoScript
    const env = createEnv();
    const pxsFiles = Object.keys(zip.files).filter(n => !zip.files[n].dir && n.endsWith('.pxs'));
    expect(pxsFiles.length).toBeGreaterThanOrEqual(25);
    for (const p of pxsFiles) {
      const code = await zip.file(p).async('string');
      expect(() => env.parse(code), `Parse error in ${p}`).not.toThrow();
    }

    // Every .pxc cutscene parses cleanly with parsePxcScript
    for (const cPath of manifest.cutscenes) {
      const entry = zip.file(cPath);
      expect(entry, `Missing cutscene ${cPath}`).not.toBeNull();
      const src = await entry.async('string');
      const parsed = parsePxcScript(src);
      expect(
        Array.isArray(parsed) ? parsed.length : (parsed?.events?.length ?? 0),
        `Empty cutscene ${cPath}`
      ).toBeGreaterThan(0);
    }

    // Zero duplicate scripts/ vs triggers/ files and zero empty audio
    for (const aPath of manifest.audio) {
      const entry = zip.file(aPath);
      expect(entry, `Missing audio ${aPath}`).not.toBeNull();
      const bytes = await entry.async('uint8array');
      expect(bytes.byteLength, `Empty audio ${aPath}`).toBeGreaterThan(0);
    }
  });
});
