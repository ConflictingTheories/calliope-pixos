import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, cleanup } from '@testing-library/react';
import { useMapPackageAssets } from '../useMapPackageAssets.js';

function createFakeZip(files) {
  const entries = Object.entries(files).map(([fullName, value]) => ({
    name: fullName.split('/').pop(),
    fullName,
    directory: false,
    data: null,
    getText: async () => (typeof value === 'string' ? value : new TextDecoder().decode(value)),
    getUint8Array: async () =>
      value instanceof Uint8Array ? value : new TextEncoder().encode(String(value)),
  }));
  return {
    entries: () => entries,
    file: target => {
      const match = entries.find(e => e.fullName === target);
      if (!match) return null;
      return {
        async: async mode => (mode === 'string' ? match.getText() : match.getUint8Array()),
      };
    },
  };
}

const SHARED_OBJ_TOWER = `
mtllib diorama-tower.mtl
usemtl mat_buildings
v 0 0 0
v 1 0 0
v 0 1 0
vt 0 0
vt 1 0
vt 0 1
f 1/1 2/2 3/3
`;

const SHARED_OBJ_COTTAGE = `
mtllib diorama-cottage.mtl
usemtl mat_buildings
v 0 0 0
v 2 0 0
v 0 2 0
vt 0 0
vt 1 0
vt 0 1
f 1/1 2/2 3/3
`;

const SHARED_MTL = `
newmtl mat_buildings
Kd 1.14 1.15 1.18
map_Kd Textures/diorama_buildings.png
`;

const FAKE_PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
const EMPTY_MANIFEST = { maps: [] };
const EMPTY_MAP = { tileset: null };
const EMPTY_OBJ = {};
const EMPTY_ARR = [];

function Harness({ zip, objects, sprites = EMPTY_ARR, onReady }) {
  const result = useMapPackageAssets({
    zip,
    manifest: EMPTY_MANIFEST,
    map: EMPTY_MAP,
    sprites,
    objects,
    propTileset: null,
    propGeometry: EMPTY_OBJ,
    propTiles: EMPTY_OBJ,
    propTextureAtlas: null,
  });
  onReady(result);
  return null;
}

describe('useMapPackageAssets blob URL lifecycle', () => {
  let createdUrls;
  let revokedUrls;
  let origCreate;
  let origRevoke;
  let counter;

  beforeEach(() => {
    createdUrls = [];
    revokedUrls = new Set();
    counter = 0;
    origCreate = URL.createObjectURL;
    origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => {
      const url = `blob:test/${++counter}`;
      createdUrls.push(url);
      return url;
    });
    URL.revokeObjectURL = vi.fn(url => {
      revokedUrls.add(url);
    });
  });

  afterEach(() => {
    cleanup();
    URL.createObjectURL = origCreate;
    URL.revokeObjectURL = origRevoke;
  });

  it('clears caches on StrictMode cleanup and reloads fresh non-revoked blob URLs', async () => {
    const zip = createFakeZip({
      'models/diorama-tower.obj': SHARED_OBJ_TOWER,
      'models/diorama-tower.mtl': SHARED_MTL,
      'models/Textures/diorama_buildings.png': FAKE_PNG,
      'sprites/hero.json': JSON.stringify({ src: 'sprites/hero.png', tileSize: 32 }),
      'sprites/hero.png': FAKE_PNG,
    });
    const objects = [{ id: 't1', type: 'diorama-tower', pos: [0, 0, 0] }];
    const sprites = [{ id: 's1', type: 'hero', pos: [1, 1, 0] }];
    let latest;

    render(
      <React.StrictMode>
        <Harness zip={zip} objects={objects} sprites={sprites} onReady={r => (latest = r)} />
      </React.StrictMode>
    );

    await waitFor(() => {
      expect(latest?.modelMeshCacheRef.current.get('diorama-tower')).toBeTruthy();
      expect(latest?.spritePreviewCacheRef.current.get('hero')).toBeTruthy();
    });

    const modelTexUrl =
      latest.modelMeshCacheRef.current.get('diorama-tower').submeshes[0].textureDataUrl;
    const spriteTexUrl = latest.spritePreviewCacheRef.current.get('hero').textureDataUrl;

    expect(modelTexUrl).toMatch(/^blob:test\//);
    expect(spriteTexUrl).toMatch(/^blob:test\//);
    expect(revokedUrls.has(modelTexUrl)).toBe(false);
    expect(revokedUrls.has(spriteTexUrl)).toBe(false);
  });

  it('deduplicates shared model texture blob URLs across multiple OBJ models', async () => {
    const zip = createFakeZip({
      'models/diorama-tower.obj': SHARED_OBJ_TOWER,
      'models/diorama-tower.mtl': SHARED_MTL,
      'models/diorama-cottage.obj': SHARED_OBJ_COTTAGE,
      'models/diorama-cottage.mtl': SHARED_MTL,
      'models/Textures/diorama_buildings.png': FAKE_PNG,
    });
    const objects = [
      { id: 't1', type: 'diorama-tower', pos: [0, 0, 0] },
      { id: 'c1', type: 'diorama-cottage', pos: [2, 0, 0] },
    ];
    let latest;

    render(<Harness zip={zip} objects={objects} onReady={r => (latest = r)} />);

    await waitFor(() => {
      expect(latest?.modelMeshCacheRef.current.get('diorama-tower')).toBeTruthy();
      expect(latest?.modelMeshCacheRef.current.get('diorama-cottage')).toBeTruthy();
    });

    const towerUrl =
      latest.modelMeshCacheRef.current.get('diorama-tower').submeshes[0].textureDataUrl;
    const cottageUrl =
      latest.modelMeshCacheRef.current.get('diorama-cottage').submeshes[0].textureDataUrl;

    expect(towerUrl).toBe(cottageUrl);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it('revokes old blob URLs and clears caches when switching zip packages', async () => {
    const zipA = createFakeZip({
      'models/diorama-tower.obj': SHARED_OBJ_TOWER,
      'models/diorama-tower.mtl': SHARED_MTL,
      'models/Textures/diorama_buildings.png': FAKE_PNG,
    });
    const zipB = createFakeZip({
      'models/diorama-cottage.obj': SHARED_OBJ_COTTAGE,
      'models/diorama-cottage.mtl': SHARED_MTL,
      'models/Textures/diorama_buildings.png': FAKE_PNG,
    });
    const towerObjects = [{ id: 't1', type: 'diorama-tower', pos: [0, 0, 0] }];
    const cottageObjects = [{ id: 'c1', type: 'diorama-cottage', pos: [0, 0, 0] }];
    let latest;

    const { rerender } = render(
      <Harness zip={zipA} objects={towerObjects} onReady={r => (latest = r)} />
    );

    await waitFor(() => {
      expect(latest?.modelMeshCacheRef.current.get('diorama-tower')).toBeTruthy();
    });
    const urlA = latest.modelMeshCacheRef.current.get('diorama-tower').submeshes[0].textureDataUrl;

    rerender(<Harness zip={zipB} objects={cottageObjects} onReady={r => (latest = r)} />);

    await waitFor(() => {
      expect(latest?.modelMeshCacheRef.current.get('diorama-cottage')).toBeTruthy();
    });
    const urlB =
      latest.modelMeshCacheRef.current.get('diorama-cottage').submeshes[0].textureDataUrl;

    expect(revokedUrls.has(urlA)).toBe(true);
    expect(latest.modelMeshCacheRef.current.has('diorama-tower')).toBe(false);
    expect(urlB).not.toBe(urlA);
    expect(revokedUrls.has(urlB)).toBe(false);
  });
});
