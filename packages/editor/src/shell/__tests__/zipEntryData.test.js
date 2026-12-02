import { Blob as NodeBlob } from 'node:buffer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { zipService } from '../../zip-manager/services/index.js';
import { readZipEntryData } from '../zipEntryData.js';

afterEach(() => vi.unstubAllGlobals());

describe('readZipEntryData', () => {
  it('reads map and cells added to the in-memory package filesystem', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    const zip = zipService.createZipFileSystem();
    const map = { name: 'Main Map', tileset: 'default' };
    const cells = [
      [0, 0],
      [0, 0],
    ];
    zip.root.addText('maps/main/map.json', JSON.stringify(map));
    zip.root.addText('maps/main/cells.json', JSON.stringify(cells));

    const entries = new Map(zip.root.children.map(entry => [entry.name, entry]));
    const mapContent = JSON.parse(
      await readZipEntryData(entries.get('maps/main/map.json'), true)
    );
    const cellsContent = JSON.parse(
      await readZipEntryData(entries.get('maps/main/cells.json'), true)
    );
    const hydratedMap = { ...mapContent, cells: cellsContent };

    expect(hydratedMap).toEqual({ ...map, cells });
    expect(new TextDecoder().decode(await readZipEntryData(entries.get('maps/main/map.json'))))
      .toBe(JSON.stringify(map));
  });
});
