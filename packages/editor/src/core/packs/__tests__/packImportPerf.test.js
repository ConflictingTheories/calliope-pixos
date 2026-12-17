import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { loadPackFromBytes } from '../packLoader.js';
import { planPackImport, rewriteRenamedJsonContent } from '../packManifest.js';
import { createZipFileSystem } from '../../project/zipFsAdapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKS_DIR = path.resolve(__dirname, '../../../../../website/packs');

describe('PixoPack (.pxpack) end-to-end import performance & integrity', () => {
  it('imports hero-rig-pack.pxpack (multi-PNG overlay pack) into a ZipFileSystem without hanging', async () => {
    const packPath = path.join(PACKS_DIR, 'hero-rig-pack.pxpack');
    if (!fs.existsSync(packPath)) return;

    const t0 = performance.now();
    const bytes = new Uint8Array(fs.readFileSync(packPath));
    const loaded = await loadPackFromBytes(bytes);
    expect(loaded.validation.valid).toBe(true);

    const zipFs = createZipFileSystem();
    zipFs.root.addText('manifest.json', JSON.stringify({ title: 'Test', overlays: [] }));

    const plan = planPackImport(loaded.manifest, loaded.files.keys(), ['manifest.json'], {
      conflict: 'rename',
    });
    expect(plan.writes.length).toBeGreaterThan(0);

    for (const { from, to } of plan.writes) {
      const raw = loaded.files.get(from);
      const payload = await rewriteRenamedJsonContent(to, raw, plan.pathMap);
      const parts = to.split('/').filter(Boolean);
      const fileName = parts.pop();
      let parent = zipFs.root;
      for (const seg of parts) parent = parent.addDirectory(seg);
      if (payload instanceof Uint8Array) parent.addUint8Array(fileName, payload);
      else parent.addText(fileName, String(payload));
    }

    // Verify chunked base64 DataURI conversion works quickly on imported PNGs
    const firstPng = plan.writes.find(w => /\.png$/i.test(w.to));
    if (firstPng) {
      const entry = zipFs.find(firstPng.to);
      expect(entry).not.toBeNull();
      const uri = await entry.getData64URI('image/png');
      expect(uri.startsWith('data:image/png;base64,')).toBe(true);
    }

    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(2000);
  });
});
