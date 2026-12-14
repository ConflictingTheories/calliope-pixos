import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { describe, it, expect } from 'vitest';
import { validatePackArchive } from '../src/pack.js';
import { parsePxcScript } from '../../core-js/src/engine/core/cutscene/PxcParser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKS_DIR = path.resolve(__dirname, '../../website/packs');
const ECOSYSTEM_JSON = path.resolve(__dirname, '../../website/data/ecosystem.json');

const OFFICIAL_PACK_FILES = [
  'hero-rig-pack.pxpack',
  'pixel-vfx-grimoire.pxpack',
  'verdant-terrace-tiles.pxpack',
  'hearth-chiptune-ost.pxpack',
  'vn-dialogue-frames.pxpack',
];

function readPngDims(buf) {
  if (!buf || buf.length < 24) return null;
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('Official .pxpack asset pack integrity', () => {
  it.each(OFFICIAL_PACK_FILES)(
    'pack "%s" passes schema validation and contains non-stub media',
    async filename => {
      const fullPath = path.join(PACKS_DIR, filename);
      expect(fs.existsSync(fullPath)).toBe(true);

      const zip = await JSZip.loadAsync(fs.readFileSync(fullPath));
      const fileEntries = Object.keys(zip.files).filter(k => !zip.files[k].dir);
      const packJson = JSON.parse(await zip.file('pack.json').async('string'));

      const validation = validatePackArchive(fileEntries, packJson);
      expect(validation.issues).toEqual([]);
      expect(validation.valid).toBe(true);

      let pngCount = 0;
      let audioCount = 0;
      let pxcCount = 0;

      for (const entryPath of fileEntries) {
        if (entryPath.endsWith('.png')) {
          pngCount += 1;
          const bytes = await zip.file(entryPath).async('nodebuffer');
          const dims = readPngDims(bytes);
          expect(dims, `${filename}:${entryPath} invalid PNG`).not.toBeNull();
          expect(dims.width).toBeGreaterThanOrEqual(32);
          expect(dims.height).toBeGreaterThanOrEqual(32);
        }
        if (/\.(ogg|wav|mp3)$/i.test(entryPath)) {
          audioCount += 1;
          const bytes = await zip.file(entryPath).async('nodebuffer');
          expect(bytes.length, `${filename}:${entryPath} looks like a stub`).toBeGreaterThan(1024);
        }
        if (entryPath.endsWith('.pxc')) {
          pxcCount += 1;
          const text = await zip.file(entryPath).async('string');
          const events = parsePxcScript(text);
          expect(events.length, `${filename}:${entryPath} parsed 0 commands`).toBeGreaterThan(0);
        }
      }

      if (filename === 'hero-rig-pack.pxpack') {
        expect(pngCount).toBeGreaterThanOrEqual(16);
      } else if (filename === 'pixel-vfx-grimoire.pxpack') {
        expect(pxcCount).toBeGreaterThanOrEqual(4);
      } else if (filename === 'verdant-terrace-tiles.pxpack') {
        expect(pngCount).toBeGreaterThanOrEqual(1);
      } else if (filename === 'hearth-chiptune-ost.pxpack') {
        expect(audioCount).toBeGreaterThanOrEqual(12);
      } else if (filename === 'vn-dialogue-frames.pxpack') {
        expect(pngCount).toBeGreaterThanOrEqual(4);
      }
    }
  );

  it('matches official asset catalog downloadPaths in ecosystem.json', () => {
    const eco = JSON.parse(fs.readFileSync(ECOSYSTEM_JSON, 'utf8'));
    const assets = eco.catalog.filter(i => i.type === 'asset');
    for (const item of assets) {
      const basename = path.basename(item.downloadPath || '');
      expect(fs.existsSync(path.join(PACKS_DIR, basename))).toBe(true);
    }
  });
});
