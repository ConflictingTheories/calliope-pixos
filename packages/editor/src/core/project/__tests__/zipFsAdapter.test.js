import fsNode from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { createZipFileSystem } from '../zipFsAdapter.js';
import { buildAssetCatalog } from '../../../shell/useAssetCatalog.js';
import { readZipEntryData } from '../../../shell/zipEntryData.js';

describe('JSZip-backed ZipFileSystem adapter', () => {
  it('supports directory trees, text/binary/dataURI writes, find, remove, and deterministic round-trip', async () => {
    const fs = createZipFileSystem();
    const mapsDir = fs.root.addDirectory('maps');
    const townDir = mapsDir.addDirectory('town');
    townDir.addText('map.json', JSON.stringify({ id: 'town', tileset: 'overworld' }));
    fs.root.addData64URI('textures/pixel.png', 'data:image/png;base64,iVBORw0KGgo=');
    const temp = fs.root.addText('temp.txt', 'remove-me');

    expect(fs.find('maps/town/map.json')?.getFullname()).toBe('maps/town/map.json');
    expect(fs.remove(temp)).toBe(true);
    expect(fs.find('temp.txt')).toBeNull();

    const bytesA = await fs.exportUint8Array();
    const bytesB = await fs.exportUint8Array();
    expect(bytesA).toEqual(bytesB);

    const restored = createZipFileSystem();
    await restored.importUint8Array(bytesA);
    const mapEntry = restored.find('maps/town/map.json');
    expect(mapEntry).toBeTruthy();
    expect(JSON.parse(await mapEntry.getText())).toEqual({ id: 'town', tileset: 'overworld' });
    const pngEntry = restored.find('textures/pixel.png');
    expect(pngEntry).toBeTruthy();
    expect((await pngEntry.getUint8Array()).length).toBeGreaterThan(0);

    // Strict-mode fullName assignment must not throw (used by MapEditor/ModelPreview)
    mapEntry.fullName = 'maps/town/map.json';
    expect(mapEntry.fullName).toBe('maps/town/map.json');

    const dropFile = new Blob(['hello'], { type: 'text/plain' });
    Object.defineProperty(dropFile, 'name', { value: 'notes.txt' });
    fs.root.addFile(dropFile);
    expect(await fs.find('notes.txt')?.getText()).toBe('hello');
  });

  it('populates AssetCatalog (categories, children, entries, sidecars) from a real .pxz archive and cloned FS', async () => {
    const pxzPath = path.resolve(
      process.cwd(),
      'packages/demos/verdant-sanctum/verdant-sanctum.pxz'
    );
    const bytes = new Uint8Array(fsNode.readFileSync(pxzPath));
    const zip = createZipFileSystem();
    await zip.importUint8Array(bytes);

    expect(zip.children.length).toBeGreaterThan(0);
    expect(zip.entries.length).toBeGreaterThan(zip.children.length);

    const manifestEntry = zip.find('manifest.json');
    expect(manifestEntry).toBeTruthy();
    const manifest = JSON.parse(await readZipEntryData(manifestEntry, true));

    const catalog = buildAssetCatalog(zip, manifest, readZipEntryData);
    expect(catalog.total).toBeGreaterThan(0);
    const categoryKeys = catalog.categories.map(c => c.key);
    expect(categoryKeys).toContain('maps');
    expect(categoryKeys).toContain('tilesets');
    expect(categoryKeys).toContain('textures');

    // Verify refreshPackageView() clone pattern in app.jsx preserves prototype getters
    const clonedZip = Object.assign(Object.create(Object.getPrototypeOf(zip)), zip);
    const clonedCatalog = buildAssetCatalog(clonedZip, manifest, readZipEntryData);
    expect(clonedCatalog.total).toBe(catalog.total);
    expect(clonedCatalog.categories.length).toBe(catalog.categories.length);
  });
});
