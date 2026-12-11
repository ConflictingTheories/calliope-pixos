import { describe, it, expect, vi } from 'vitest';
import JSZip from 'jszip';
import { importTiledMap } from '../tiledImporter.js';
import { deriveProjectId } from '../../../shell/useProjectArchitecture.js';
import { resolveToolForFile, getTool } from '../../../shell/toolRegistry.js';
import { BridgedProjectRepository } from '../../project/repository.js';
import { createHubTarget, isHubTargetAvailable } from '../../../svrn-publish/upload.js';

describe('Editor Audit Remediation Regressions', () => {
  it('ED-02: deriveProjectId produces stable slugged project IDs', () => {
    expect(deriveProjectId(null, false)).toBeNull();
    expect(deriveProjectId({ title: 'My Great RPG!' }, true)).toBe('my-great-rpg');
    expect(deriveProjectId({ id: 'rpg_01', title: 'Other' }, true)).toBe('rpg_01');
  });

  it('ED-03: toolRegistry includes perspective tools and anchors file matchers to package paths', () => {
    expect(getTool('mode-editor')).toBeTruthy();
    expect(getTool('shader-editor')).toBeTruthy();
    expect(getTool('network-editor')).toBeTruthy();
    expect(getTool('update-tracker')).toBeTruthy();

    // Unrelated JSON files with "map" or "tile" in the name should not hijack specialized editors
    const unrelated = resolveToolForFile('data/sitemap.json');
    expect(unrelated?.id).not.toBe('map-editor');
  });

  it('ED-06: tiledImporter supports multi-tileset GIDs, flip flags, base64 layers, and rejects compressed layers', () => {
    const FLIP_H = 0x80000000;
    const rawCells = new Uint32Array([1 | FLIP_H, 11, 2, 0]);
    const b64 = Buffer.from(rawCells.buffer).toString('base64');

    const res = importTiledMap(
      {
        width: 2,
        height: 2,
        tilewidth: 16,
        tileheight: 16,
        tilesets: [
          { firstgid: 1, name: 'ground', tilecount: 10 },
          { firstgid: 11, name: 'props', tilecount: 10 },
        ],
        layers: [
          {
            type: 'tilelayer',
            name: 'Base',
            encoding: 'base64',
            data: b64,
          },
        ],
      },
      { mapId: 'multi' }
    );

    expect(res.tilesetIds).toEqual(['ground', 'props']);
    expect(res.flippedTiles).toBe(1);
    expect(res.files['maps/multi/transforms.json']).toBeTruthy();

    expect(() =>
      importTiledMap(
        {
          width: 1,
          height: 1,
          tilesets: [{ firstgid: 1, name: 'ground' }],
          layers: [
            {
              type: 'tilelayer',
              name: 'Compressed',
              encoding: 'base64',
              compression: 'zlib',
              data: 'eJxjYGBgAAAABAAB',
            },
          ],
        },
        { mapId: 'bad' }
      )
    ).toThrow(/compressed/i);
  });

  it('ED-07: BridgedProjectRepository.importProject extracts zip bytes and hub target availability is explicit', async () => {
    const zip = new JSZip();
    zip.file('manifest.json', JSON.stringify({ title: 'Imported' }));
    zip.file('maps/start/map.json', JSON.stringify({ width: 4, height: 4 }));
    const bytes = await zip.generateAsync({ type: 'uint8array' });

    const written = new Map();
    const repo = new BridgedProjectRepository({
      read: async p => written.get(p),
      write: async (p, d) => {
        written.set(p, d);
      },
      list: async () => [...written.keys()],
      exists: async p => written.has(p),
    });

    await repo.importProject(bytes);
    expect(written.has('manifest.json')).toBe(true);
    expect(written.has('maps/start/map.json')).toBe(true);

    const disabledHub = createHubTarget();
    expect(isHubTargetAvailable(disabledHub)).toBe(false);

    const enabledHub = createHubTarget({
      endpoint: 'https://hub.example/upload',
      enabled: true,
      fetchImpl: vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ id: 'pub-1', url: 'https://hub.example/pub-1' }),
      }),
    });
    expect(isHubTargetAvailable(enabledHub)).toBe(true);
  });
});
