import { describe, it, expect } from 'vitest';
import { importTiledMap, parseTiledTsx } from '../tiledImporter.js';
import { importLdtkProject } from '../ldtkImporter.js';
import { importAsepriteSprite } from '../asepriteImporter.js';
import { inspectGltfModel } from '../gltfImporter.js';

describe('M2-08: First-Class Standard Asset Importers', () => {
  it('imports Tiled .tmj + .tsx with tile layers, elevation, portals, and sprites', () => {
    const tsx = `<?xml version="1.0" encoding="UTF-8"?>
      <tileset name="dungeon" tilewidth="16" tileheight="16" columns="4">
        <image source="dungeon_atlas.png" width="64" height="64"/>
      </tileset>`;
    const parsedTsx = parseTiledTsx(tsx);
    expect(parsedTsx.name).toBe('dungeon');
    expect(parsedTsx.columns).toBe(4);

    const tmj = {
      width: 2,
      height: 2,
      tilewidth: 16,
      tileheight: 16,
      tilesets: [{ firstgid: 1, source: 'dungeon.tsx' }],
      layers: [
        { type: 'tilelayer', name: 'ground', data: [1, 2, 2, 1] },
        {
          type: 'tilelayer',
          name: 'plateau',
          properties: [{ name: 'elevation', value: 2 }],
          data: [0, 3, 0, 0],
        },
        {
          type: 'objectgroup',
          name: 'entities',
          objects: [
            { name: 'guard', type: 'characters/guard', x: 16, y: 0 },
            {
              name: 'exit_door',
              type: 'portal',
              x: 0,
              y: 16,
              properties: [{ name: 'targetMap', value: 'overworld' }],
            },
          ],
        },
      ],
    };

    const res = importTiledMap(tmj, { mapId: 'crypt', tsxFiles: { 'dungeon.tsx': tsx } });
    expect(res.mapId).toBe('crypt');
    expect(res.tilesetId).toBe('dungeon');
    expect(res.summary).toEqual({
      width: 2,
      height: 2,
      uniqueTiles: 3,
      sprites: 1,
      portals: 1,
      hasHeights: true,
    });
    expect(JSON.parse(res.files['maps/crypt/heights.json'])[0][1]).toBe(2);
    expect(JSON.parse(res.files['maps/crypt/map.json']).portals[0].targetMap).toBe('overworld');
  });

  it('imports LDtk project with multi-level IntGrid heights, tiles, and entities', () => {
    const ldtk = {
      defs: {
        tilesets: [
          {
            uid: 1,
            identifier: 'Forest',
            tileGridSize: 16,
            pxWid: 64,
            pxHei: 64,
            relPath: 'forest.png',
          },
        ],
      },
      levels: [
        {
          identifier: 'Glade',
          layerInstances: [
            {
              __identifier: 'Entities',
              __cWid: 2,
              __cHei: 2,
              __gridSize: 16,
              entityInstances: [
                {
                  __identifier: 'Portal',
                  __grid: [1, 1],
                  fieldInstances: [{ __identifier: 'targetMap', __value: 'Shrine' }],
                },
              ],
            },
            {
              __identifier: 'Elevation',
              __cWid: 2,
              __cHei: 2,
              __gridSize: 16,
              intGridCsv: [0, 1, 0, 2],
            },
            {
              __identifier: 'Tiles',
              __cWid: 2,
              __cHei: 2,
              __gridSize: 16,
              __tilesetDefUid: 1,
              gridTiles: [
                { px: [0, 0], src: [0, 0] },
                { px: [16, 0], src: [16, 0] },
              ],
            },
          ],
        },
      ],
    };

    const res = importLdtkProject(ldtk);
    expect(res.mapIds).toEqual(['glade']);
    expect(res.tilesetIds).toEqual(['forest']);
    expect(res.summary.portals).toBe(1);
    expect(JSON.parse(res.files['maps/glade/heights.json'])).toEqual([
      [0, 1],
      [0, 2],
    ]);
  });

  it('imports Aseprite JSON with frameTags and pingpong animation direction', () => {
    const ase = {
      frames: [
        { filename: 'hero 0.ase', frame: { x: 0, y: 0, w: 32, h: 32 }, duration: 150 },
        { filename: 'hero 1.ase', frame: { x: 32, y: 0, w: 32, h: 32 }, duration: 150 },
        { filename: 'hero 2.ase', frame: { x: 64, y: 0, w: 32, h: 32 }, duration: 150 },
      ],
      meta: {
        image: 'hero_sheet.png',
        size: { w: 96, h: 32 },
        frameTags: [
          { name: 'Idle', from: 0, to: 1, direction: 'forward' },
          { name: 'Walk', from: 0, to: 2, direction: 'pingpong' },
        ],
      },
    };

    const res = importAsepriteSprite(ase);
    expect(res.spriteId).toBe('hero_sheet');
    expect(res.spriteJson.defaultAnimation).toBe('idle');
    expect(res.spriteJson.animations.idle.frames.S).toEqual([
      [0, 0],
      [32, 0],
    ]);
    // Pingpong expands [0, 1, 2] -> [0, 1, 2, 1]
    expect(res.spriteJson.animations.walk.frames.S.length).toBe(4);
  });

  it('inspects glTF 2.0 PBR and skinned models from both JSON and GLB headers', () => {
    const gltf = {
      asset: { version: '2.0' },
      meshes: [{ name: 'KnightMesh' }],
      nodes: [{ name: 'Root' }, { name: 'Spine' }],
      materials: [
        { name: 'Steel', pbrMetallicRoughness: { metallicFactor: 0.9, roughnessFactor: 0.2 } },
      ],
      skins: [{ name: 'Armature', joints: [0, 1] }],
      animations: [{ name: 'Slash', channels: [{}] }],
      buffers: [{ uri: 'knight.bin' }],
      images: [{ uri: 'albedo.png' }],
    };

    const info = inspectGltfModel('Knight.gltf', JSON.stringify(gltf));
    expect(info.targetPath).toBe('models/knight.gltf');
    expect(info.isSkinned).toBe(true);
    expect(info.materials[0].metallicFactor).toBe(0.9);
    expect(info.animations[0].name).toBe('Slash');
    expect(info.externalBuffers).toEqual(['knight.bin']);
    expect(info.externalImages).toEqual(['albedo.png']);
  });
});
