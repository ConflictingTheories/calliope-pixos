/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { useMapPackageAssets } from '../../map-editor/hooks/useMapPackageAssets.js';
import { loadTilesetWithExtends } from '../../../shared/extendsUtils.js';

function makeMockZip(initialFiles = {}) {
  const files = { ...initialFiles };
  const buildTree = () => {
    const root = { name: '', directory: true, children: [] };
    for (const [fullPath, content] of Object.entries(files)) {
      const parts = fullPath.split('/');
      let dir = root;
      for (let i = 0; i < parts.length - 1; i++) {
        let next = dir.children.find(c => c.directory && c.name === parts[i]);
        if (!next) {
          next = { name: parts[i], directory: true, children: [] };
          dir.children.push(next);
        }
        dir = next;
      }
      const fileName = parts[parts.length - 1];
      dir.children.push({
        name: fileName,
        fullName: fullPath,
        directory: false,
        getText: async () => content,
      });
    }
    return root;
  };
  const zip = {
    get root() {
      return buildTree();
    },
    setFile(p, content) {
      files[p] = content;
    },
  };
  return zip;
}

describe('Studio Shared Saved State — TilesetStudio → Map Editor Live Sync', () => {
  it('loadTilesetWithExtends gives local tiles.json precedence over tileset.json and resolves string extends', async () => {
    const zip = makeMockZip({
      'tilesets/base/tileset.json': JSON.stringify({
        name: 'base',
        tileSize: 16,
        textures: { FLOOR: [0, 0] },
      }),
      'tilesets/base/tiles.json': JSON.stringify({ FLOOR: ['FLAT', 'FLOOR', 0] }),
      'tilesets/base/geometry.json': JSON.stringify({ FLAT: { type: 15, vertices: [] } }),
      'tilesets/village/tileset.json': JSON.stringify({
        name: 'village',
        extends: 'base',
        textures: { COBBLE: [1, 0] },
        tiles: { FLOOR: ['OLD_FLAT', 'FLOOR', 0] },
      }),
      'tilesets/village/tiles.json': JSON.stringify({
        FLOOR: ['FLAT', 'FLOOR', 0],
        NEW_COBBLE: ['FLAT', 'COBBLE', 0],
      }),
    });

    const resolved = await loadTilesetWithExtends(zip, 'tilesets/village', entry =>
      entry.getText()
    );
    expect(resolved.tiles.FLOOR).toEqual(['FLAT', 'FLOOR', 0]);
    expect(resolved.tiles.NEW_COBBLE).toEqual(['FLAT', 'COBBLE', 0]);
    expect(resolved.geometry.FLAT).toBeDefined();
  });

  it('useMapPackageAssets immediately exposes newly saved tiles and newly saved sprites on px:package-file-saved', async () => {
    const zip = makeMockZip({
      'tilesets/village/tileset.json': JSON.stringify({
        name: 'village',
        tileSize: 16,
        textures: { FLOOR: [0, 0], MOSS: [1, 0] },
      }),
      'tilesets/village/tiles.json': JSON.stringify({
        FLOOR: ['FLAT', 'FLOOR', 0],
      }),
      'tilesets/village/geometry.json': JSON.stringify({
        FLAT: { type: 15, vertices: [] },
      }),
    });

    const stableManifest = { maps: ['main'], modes: ['explore'] };
    const stableMap = { id: 'main', tileset: 'village' };
    const stableSprites = [];
    const stableObjects = [];
    const stablePropTileset = { name: 'village', textures: { FLOOR: [0, 0] } };
    const stablePropGeometry = { FLAT: { type: 15, vertices: [] } };
    const stablePropTiles = { FLOOR: ['FLAT', 'FLOOR', 0] };

    let latestPkg = null;
    function Harness() {
      latestPkg = useMapPackageAssets({
        zip,
        manifest: stableManifest,
        map: stableMap,
        sprites: stableSprites,
        objects: stableObjects,
        propTileset: stablePropTileset,
        propGeometry: stablePropGeometry,
        propTiles: stablePropTiles,
        propTextureAtlas: null,
      });
      return <div data-testid="tiles">{Object.keys(latestPkg.tiles || {}).join(',')}</div>;
    }

    const { getByTestId } = render(<Harness />);
    expect(getByTestId('tiles').textContent).toBe('FLOOR');

    // Simulate TilesetStudio adding MOSS_TILE and saving tilesets/village/tiles.json
    zip.setFile(
      'tilesets/village/tiles.json',
      JSON.stringify({
        FLOOR: ['FLAT', 'FLOOR', 0],
        MOSS_TILE: ['FLAT', 'MOSS', 0],
      })
    );
    zip.setFile('sprites/hero.json', JSON.stringify({ type: 'hero' }));

    document.dispatchEvent(
      new CustomEvent('px:package-file-saved', {
        detail: {
          path: 'tilesets/village/tiles.json',
          paths: ['tilesets/village/tiles.json', 'sprites/hero.json'],
          zip,
        },
      })
    );

    await waitFor(() => {
      expect(getByTestId('tiles').textContent).toContain('MOSS_TILE');
      expect(latestPkg.availableSprites).toContain('hero');
    });
  });
});
