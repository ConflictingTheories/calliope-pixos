import { Blob as NodeBlob } from 'node:buffer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readZipEntryData } from '../../shell/zipEntryData.js';
import { zipService } from '../../zip-manager/services/index.js';
import { loadTilesetWithExtends } from '../extends-utils.js';

afterEach(() => vi.unstubAllGlobals());

describe('loadTilesetWithExtends', () => {
  it('resolves separately stored tiles and geometry through the extends chain', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    const zip = zipService.createZipFileSystem();
    zip.root.addText(
      'tilesets/sewer/tileset.json',
      JSON.stringify({ name: 'sewer', extends: ['common'], src: 'sewer.png' })
    );
    zip.root.addText('tilesets/common/tileset.json', JSON.stringify({ name: 'common' }));
    zip.root.addText(
      'tilesets/sewer/tiles.json',
      JSON.stringify({ extends: ['common'], SEWER_TILE: 'WATER_TILE' })
    );
    zip.root.addText(
      'tilesets/common/tiles.json',
      JSON.stringify({ FLOOR: 'FLAT_ALL', WATER: 'WATER' })
    );
    zip.root.addText(
      'tilesets/sewer/geometry.json',
      JSON.stringify({ extends: ['common'], SEWER_TILE: { type: 0 } })
    );
    zip.root.addText(
      'tilesets/common/geometry.json',
      JSON.stringify({ FLAT_ALL: { type: 1 }, WATER: { type: 0 } })
    );

    const resolved = await loadTilesetWithExtends(
      zip,
      'sewer',
      (entry, asText) => readZipEntryData(entry, asText)
    );

    expect(resolved.tiles).toEqual({
      FLOOR: 'FLAT_ALL',
      WATER: 'WATER',
      SEWER_TILE: 'WATER_TILE',
    });
    expect(resolved.geometry).toEqual({
      FLAT_ALL: { type: 1 },
      WATER: { type: 0 },
      SEWER_TILE: { type: 0 },
    });
  });
});
