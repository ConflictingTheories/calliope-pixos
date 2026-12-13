import { describe, it, expect } from 'vitest';
import {
  autoSliceFullSheet,
  parseTiledJson,
  parseTiledXml,
  parseAtlasJson,
  importThirdPartyTileset,
} from '../tilesetImporters.js';

describe('tilesetImporters', () => {
  it('slices an entire sheet grid while preserving occupied cells', () => {
    const res = autoSliceFullSheet({
      sheetWidth: 64,
      sheetHeight: 32,
      tileSize: 16,
      prefix: 'GROUND',
      existingTextures: { GRASS: [0, 0] },
      skipOccupied: true,
    });
    expect(res.cols).toBe(4);
    expect(res.rows).toBe(2);
    expect(res.added).toBe(7);
    expect(res.textures.GRASS).toEqual([0, 0]);
    expect(Object.keys(res.textures)).toHaveLength(8);
  });

  it('parses Tiled JSON (.tsj) with terrain flags and tile animations', () => {
    const tsj = JSON.stringify({
      name: 'Overworld',
      tilewidth: 16,
      tileheight: 16,
      tilecount: 4,
      columns: 2,
      image: '../images/overworld.png',
      imagewidth: 32,
      imageheight: 32,
      tiles: [
        {
          id: 0,
          type: 'Water',
          properties: [{ name: 'water', value: true }],
          animation: [
            { tileid: 0, duration: 250 },
            { tileid: 1, duration: 250 },
          ],
        },
        { id: 2, class: 'Cliff', properties: [{ name: 'solid', value: true }] },
      ],
    });
    const out = importThirdPartyTileset(tsj);
    expect(out.format).toBe('tiled-json');
    expect(out.tileSize).toBe(16);
    expect(out.sheetSize).toEqual([32, 32]);
    expect(out.textures.WATER).toEqual([0, 0]);
    expect(out.textures.CLIFF).toEqual([0, 1]);
    expect(out.tileMetadata.WATER.flags.water).toBe(true);
    expect(out.tileMetadata.CLIFF.flags.solid).toBe(true);
    expect(out.animations.WATER.frames).toEqual(['WATER', 'TILE_1']);
    expect(out.animations.WATER.fps).toBe(4);
  });

  it('parses Tiled XML (.tsx) tilesets', () => {
    const tsx = `<?xml version="1.0" encoding="UTF-8"?>
<tileset name="Dungeon" tilewidth="32" tileheight="32" tilecount="2" columns="2">
  <image source="dungeon.png" width="64" height="32"/>
  <tile id="1" type="Lava">
    <properties><property name="hazard" value="true"/></properties>
  </tile>
</tileset>`;
    const out = parseTiledXml(tsx);
    expect(out.format).toBe('tiled-tsx');
    expect(out.name).toBe('Dungeon');
    expect(out.tileSize).toBe(32);
    expect(out.textures.LAVA).toEqual([1, 0]);
    expect(out.tileMetadata.LAVA.flags.hazard).toBe(true);
  });

  it('parses Aseprite JSON with frameTags into tile animations', () => {
    const ase = {
      frames: {
        'torch_0.png': { frame: { x: 0, y: 0, w: 16, h: 16 }, duration: 125 },
        'torch_1.png': { frame: { x: 16, y: 0, w: 16, h: 16 }, duration: 125 },
      },
      meta: {
        app: 'http://www.aseprite.org/',
        image: 'torch.png',
        size: { w: 32, h: 16 },
        frameTags: [{ name: 'burn', from: 0, to: 1 }],
      },
    };
    const out = parseAtlasJson(ase);
    expect(out.format).toBe('aseprite-json');
    expect(out.textures.TORCH_0).toEqual([0, 0]);
    expect(out.textures.TORCH_1).toEqual([1, 0]);
    expect(out.animations.TORCH_0.frames).toEqual(['TORCH_0', 'TORCH_1']);
    expect(out.animations.TORCH_0.fps).toBe(8);
  });

  it('parses TexturePacker JSON array format', () => {
    const tp = {
      frames: [
        { filename: 'brick.png', frame: { x: 0, y: 0, w: 16, h: 16 } },
        { filename: 'stone.png', frame: { x: 16, y: 16, w: 16, h: 16 } },
      ],
      meta: { image: 'atlas.png', size: { w: 32, h: 32 } },
    };
    const out = importThirdPartyTileset(JSON.stringify(tp));
    expect(out.format).toBe('texturepacker-json');
    expect(out.textures.BRICK).toEqual([0, 0]);
    expect(out.textures.STONE).toEqual([1, 1]);
  });
});
