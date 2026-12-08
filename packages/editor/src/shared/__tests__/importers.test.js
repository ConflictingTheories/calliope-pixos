import { describe, it, expect } from 'vitest';
import { importTiledMap, importAsepriteSprite } from '../importers.js';

describe('External Asset Importers (Tiled & Aseprite)', () => {
  it('converts a Tiled JSON map (.tmj) with tile, height, and portal object layers', () => {
    const tiled = {
      name: 'courtyard',
      width: 3,
      height: 2,
      tilewidth: 16,
      tileheight: 16,
      tilesets: [{ name: 'stone_set', firstgid: 1 }],
      layers: [
        {
          type: 'tilelayer',
          name: 'Ground',
          data: [1, 1, 2, 1, 0, 2],
        },
        {
          type: 'tilelayer',
          name: 'Heights',
          data: [0, 0, 1, 0, 0, 2],
        },
        {
          type: 'objectgroup',
          name: 'Entities',
          objects: [
            {
              id: 1,
              name: 'gate_north',
              type: 'portal',
              x: 32,
              y: 16,
              properties: [
                { name: 'targetMap', value: 'overworld' },
                { name: 'targetPortal', value: 'south_gate' },
              ],
            },
          ],
        },
      ],
    };

    const res = importTiledMap(tiled, { gidToTile: { 1: 'FLOOR', 2: 'WALL' } });
    expect(res.map.id).toBe('courtyard');
    expect(res.map.tileset).toBe('stone_set');
    expect(res.cells).toEqual([
      ['FLOOR', 'FLOOR', 'WALL'],
      ['FLOOR', 'EMPTY', 'WALL'],
    ]);
    expect(res.heights).toEqual([
      [0, 0, 1],
      [0, 0, 2],
    ]);
    expect(res.sprites).toHaveLength(1);
    expect(res.sprites[0]).toMatchObject({
      id: 'gate_north',
      type: 'furniture/portal',
      pos: [2, 1, 2],
      zones: ['overworld'],
      targetPortal: 'south_gate',
    });
  });

  it('converts an Aseprite JSON export with frameTags into a PixoSpritz v2 sprite definition', () => {
    const aseprite = {
      frames: [
        { filename: 'hero 0.ase', frame: { x: 0, y: 0, w: 32, h: 48 }, duration: 150 },
        { filename: 'hero 1.ase', frame: { x: 32, y: 0, w: 32, h: 48 }, duration: 150 },
        { filename: 'hero 2.ase', frame: { x: 64, y: 0, w: 32, h: 48 }, duration: 100 },
        { filename: 'hero 3.ase', frame: { x: 96, y: 0, w: 32, h: 48 }, duration: 100 },
      ],
      meta: {
        image: 'textures/hero.png',
        size: { w: 128, h: 48 },
        frameTags: [
          { name: 'idle', from: 0, to: 1 },
          { name: 'walk', from: 2, to: 3 },
        ],
      },
    };

    const { sprite } = importAsepriteSprite(aseprite);
    expect(sprite.src).toBe('textures/hero.png');
    expect(sprite.tileSize).toEqual([32, 48]);
    expect(sprite.sheetSize).toEqual([128, 48]);
    expect(sprite.animations.idle).toEqual({ frames: [0, 1], frameTime: 150, loop: true });
    expect(sprite.animations.walk).toEqual({ frames: [2, 3], frameTime: 100, loop: true });
  });
});
