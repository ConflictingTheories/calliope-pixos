import { describe, it, expect } from 'vitest';
import Zone from '../src/engine/core/scene/zone.js';

function makeTestZone({
  tileWalkable = false,
  attributes = {},
  wrapAttributesObject = false,
  objects = [],
} = {}) {
  const zone = new Zone('test-zone', { id: 'test-world', engine: {} });
  zone.size = [5, 5];
  zone.bounds = [0, 0, 5, 5];
  zone.walkability = new Uint8Array(25).fill(tileWalkable ? 0xff : 0);
  zone.tileset = { getTileWalkPoly: () => null };
  zone.cells = Array.from({ length: 25 }, () => [0, 0, 0]);
  zone.heights = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => 0));
  const grid = Array.from({ length: 5 }, (_, y) =>
    Array.from({ length: 5 }, (_, x) => attributes[`${x},${y}`] || {})
  );
  zone.attributes = wrapAttributesObject
    ? { geoPanels: [], geoSymbols: [], cells: grid }
    : grid;
  zone.objectDict = Object.create(null);
  for (const obj of objects) {
    zone.objectDict[obj.id] = obj;
  }
  return zone;
}

describe('Zone 3D object contact physics & invisible overpasses', () => {
  it('allows walking on top of a walkable_top 3D bridge object over non-walkable water', () => {
    const bridge = {
      id: 'wood_bridge',
      pos: { x: 2, y: 2, z: 0 },
      scale: [1, 1, 1],
      contactMode: 'walkable_top',
      contactFootprint: [3, 1],
      surfaceOffsetZ: 0.25,
      underpassWalkable: false,
      blocking: true,
      walkable: false,
    };
    const zone = makeTestZone({ tileWalkable: false, objects: [bridge] });

    // Cells under the 3x1 bridge footprint are walkable via object_surface
    expect(zone.isWalkable(2, 2)).toBe(true);
    expect(zone.isWalkable(1, 2)).toBe(true);
    expect(zone.isWalkable(3, 2)).toBe(true);

    // Adjacent water cell (2, 4) has no bridge -> not walkable
    expect(zone.isWalkable(2, 4)).toBe(false);

    // Elevation layers and getHeight lift the actor onto the bridge deck
    const layers = zone.getElevationLayers(2, 2);
    const objLayer = layers.find(l => l.type === 'object_surface');
    expect(objLayer).toBeDefined();
    expect(objLayer.objectId).toBe('wood_bridge');
    expect(objLayer.walkable).toBe(true);
    expect(objLayer.z).toBeCloseTo(1.25, 3);
    expect(zone.getHeight(2.5, 2.5)).toBeCloseTo(1.25, 3);
  });

  it('computes logical tile footprint for normalized large GLTF models scaled by userScale', () => {
    // 100-unit GLTF model normalized with norm = 0.01 and scaled 3x wide in X
    const scaledBridge = {
      id: 'gltf_bridge',
      pos: { x: 2, y: 2, z: 0 },
      size: { x: 100, y: 50, z: 100 },
      scale: { x: 0.03, y: 0.01, z: 0.01 },
      userScale: [3, 1, 1],
      contactMode: 'walkable_top',
      contactFootprint: [1, 1],
      surfaceOffsetZ: 0,
      underpassWalkable: false,
      blocking: true,
      walkable: false,
    };
    const zone = makeTestZone({ tileWalkable: false, objects: [scaledBridge] });

    // Footprint = contactFootprint[0] * userScale[0] = 3 tiles centered on x=2 => [0.5, 3.5]
    expect(zone.isWalkable(1, 2)).toBe(true);
    expect(zone.isWalkable(2, 2)).toBe(true);
    expect(zone.isWalkable(3, 2)).toBe(true);
    expect(zone.isWalkable(4, 2)).toBe(false);
    expect(zone.getHeight(2, 2)).toBeCloseTo(1.0, 3);
  });

  it('blocks walking on solid 3D objects and ignores pass-through decorative objects', () => {
    const boulder = {
      id: 'boulder',
      pos: { x: 1, y: 1, z: 0 },
      contactMode: 'solid',
      blocking: true,
      walkable: false,
    };
    const flower = {
      id: 'flower',
      pos: { x: 3, y: 3, z: 0 },
      contactMode: 'none',
      blocking: true,
      walkable: false,
    };
    const zone = makeTestZone({ tileWalkable: true, objects: [boulder, flower] });

    expect(zone.isWalkable(1, 1)).toBe(false);
    expect(zone.isWalkable(3, 3)).toBe(true);
  });

  it('supports { geoPanels, geoSymbols, cells } attributes.json format for invisible overpasses & stairs', () => {
    const zone = makeTestZone({
      tileWalkable: false,
      wrapAttributesObject: true,
      attributes: {
        '2,2': {
          elevationType: 'overpass',
          invisible: true,
          upperZ: 1.5,
          underpassWalkable: false,
        },
        '2,3': {
          elevationType: 'stairs',
          upperZ: 2.0,
          stairsDir: 'N',
        },
      },
    });

    expect(zone.isWalkable(2, 2)).toBe(true);
    expect(zone.isWalkable(2, 1)).toBe(false);
    expect(zone.getHeight(2.5, 2.5)).toBeCloseTo(1.5, 3);

    // Stairs facing North rise toward +Y (matching editor preview & ZoneMeshBuilder)
    expect(zone.isWalkable(2, 3)).toBe(true);
    expect(zone.getHeight(2.5, 3.25)).toBeCloseTo(0.5, 3);
    expect(zone.getHeight(2.5, 3.75)).toBeCloseTo(1.5, 3);

    const layers = zone.getElevationLayers(2, 2);
    expect(layers.some(l => l.type === 'overpass' && l.z === 1.5 && l.walkable)).toBe(true);
  });

  it('disambiguates underpass vs upper deck using currentZ when underpassWalkable is true', () => {
    const zone = makeTestZone({
      tileWalkable: true,
      wrapAttributesObject: true,
      attributes: {
        '2,2': {
          elevationType: 'overpass',
          upperZ: 2.0,
          underpassWalkable: true,
        },
      },
    });

    // Actor walking underneath stays at ground level (0)
    expect(zone.getHeight(2.5, 2.5, 0.1)).toBeCloseTo(0, 3);
    // Actor entering from upper level stays on the overpass deck (2.0)
    expect(zone.getHeight(2.5, 2.5, 1.8)).toBeCloseTo(2.0, 3);
    // Exact midpoint tie (z = 1.0 between ground 0 and deck 2.0) favors upper deck
    expect(zone.getHeight(2.5, 2.5, 1.0)).toBeCloseTo(2.0, 3);
  });

  it('keeps avatar on top of an overpass across continuous PixoScript move_sprite steps while still allowing walking underneath', async () => {
    const { default: PixoScriptLibrary } = await import(
      '../src/engine/scripting/PixoScriptLibrary.js'
    );
    const zone = makeTestZone({
      tileWalkable: true,
      wrapAttributesObject: true,
      attributes: {
        '1,2': { elevationType: 'stairs', upperZ: 2.0, stairsDir: 'E' },
        '2,2': { elevationType: 'overpass', upperZ: 2.0, underpassWalkable: true },
        '3,2': { elevationType: 'overpass', upperZ: 2.0, underpassWalkable: true },
      },
    });

    const avatar = {
      id: 'avatar',
      pos: { x: 1.05, y: 2.5, z: 0 },
      setFacing: () => {},
      playAnimation: () => {},
    };
    zone.spriteDict.avatar = avatar;

    const fakePixoscript = {
      Table: class FakeTable {
        constructor(obj) {
          Object.assign(this, obj);
        }
      },
      utils: { ensureArray: v => v, coerceToNumber: Number },
    };
    const engine = { world: { currentZone: zone, spriteDict: zone.spriteDict } };
    const lib = new PixoScriptLibrary(fakePixoscript).getLibrary(engine, { zone });

    // Climb East stairs (x: 1.05 -> 2.05) and walk across two overpass tiles
    for (let i = 0; i < 10; i++) {
      lib.move_sprite('avatar', 0.2, 0);
    }
    expect(avatar.pos.x).toBeCloseTo(3.05, 2);
    expect(avatar.pos.z).toBeCloseTo(2.0, 2);

    // Reset avatar to ground level south of the overpass and walk underneath (North into y=2)
    avatar.pos.x = 2.5;
    avatar.pos.y = 1.5;
    avatar.pos.z = 0;
    for (let i = 0; i < 5; i++) {
      lib.move_sprite('avatar', 0, 0.2);
    }
    expect(avatar.pos.y).toBeCloseTo(2.5, 2);
    expect(avatar.pos.z).toBeCloseTo(0, 2);
  });
});
