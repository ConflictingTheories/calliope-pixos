/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Inheritance resolution and unified cross-file diagnostics for `TilesetBundle`.
 */

import {
  normalizeExtendsList,
  resolveExtendsWithProvenance,
} from 'pixospritz-core/engine/utils/extendsMerge.js';
import { unwrapGeometryDoc, splitTilesDoc } from './tilesetBundleDocs.js';

/**
 * Resolves inherited geometry, tiles, and tileset layers from `extends` chains.
 * @param {{
 *   tileset: Record<string, any>,
 *   tiles: Record<string, any>,
 *   geometry: Record<string, any>,
 *   loadParentComponent?: (parentName: string, fileName: 'tileset.json'|'tiles.json'|'geometry.json') => Promise<Record<string, any> | null>
 * }} params
 * @returns {Promise<{
 *   resolvedTileset: Record<string, any>,
 *   resolvedTiles: Record<string, Array<any>>,
 *   resolvedGeometry: Record<string, any>,
 *   provenance: {
 *     textures: Record<string, { source: string, overridden: boolean }>,
 *     tiles: Record<string, { source: string, overridden: boolean }>,
 *     geometry: Record<string, { source: string, overridden: boolean }>,
 *   },
 *   cycles: string[],
 *   missing: string[],
 * }>}
 */
export async function resolveBundleInheritance({
  tileset,
  tiles,
  geometry,
  loadParentComponent = null,
}) {
  const safeLoad = async (parentName, fileName) => {
    if (typeof loadParentComponent !== 'function') return null;
    try {
      return await loadParentComponent(parentName, fileName);
    } catch {
      return null;
    }
  };

  const rootExtends = normalizeExtendsList(tileset?.extends);

  // 1. Tileset inheritance
  const tsRes = await resolveExtendsWithProvenance(
    tileset || {},
    parent => safeLoad(parent, 'tileset.json'),
    { sourceName: 'local' }
  );

  // 2. Geometry inheritance (combines tileset-level extends + geometry.json extends)
  const unwrappedGeo = unwrapGeometryDoc(geometry);
  const geoExtends = Array.from(new Set([...rootExtends, ...unwrappedGeo.extendsList]));
  const geoInput =
    geoExtends.length > 0
      ? { ...unwrappedGeo.shapes, extends: geoExtends }
      : { ...unwrappedGeo.shapes };
  const geoRes = await resolveExtendsWithProvenance(
    geoInput,
    async parent => {
      const parentRaw = await safeLoad(parent, 'geometry.json');
      if (!parentRaw) return null;
      const pUnwrapped = unwrapGeometryDoc(parentRaw);
      return pUnwrapped.extendsList.length > 0
        ? { ...pUnwrapped.shapes, extends: pUnwrapped.extendsList }
        : pUnwrapped.shapes;
    },
    { sourceName: 'local' }
  );

  // 3. Tiles inheritance (combines tileset-level extends + tiles.json extends)
  const splitTiles = splitTilesDoc(tiles);
  const tilesExtends = Array.from(
    new Set([...rootExtends, ...normalizeExtendsList(splitTiles.meta?.extends)])
  );
  const tilesInput =
    tilesExtends.length > 0
      ? { ...splitTiles.defs, extends: tilesExtends }
      : { ...splitTiles.defs };
  const tilesRes = await resolveExtendsWithProvenance(
    tilesInput,
    async parent => {
      const parentRaw = await safeLoad(parent, 'tiles.json');
      if (!parentRaw) return null;
      const pSplit = splitTilesDoc(parentRaw);
      const pExt = normalizeExtendsList(pSplit.meta?.extends);
      return pExt.length > 0 ? { ...pSplit.defs, extends: pExt } : pSplit.defs;
    },
    { sourceName: 'local' }
  );

  // Extract texture provenance from local vs inherited tileset textures
  const textureProvenance = {};
  const localTextures = tileset?.textures || {};
  const resolvedTextures = tsRes.resolved?.textures || {};
  for (const texName of Object.keys(resolvedTextures)) {
    const isLocal = texName in localTextures;
    textureProvenance[texName] = {
      source: isLocal ? 'local' : rootExtends[0] || 'inherited',
      overridden: isLocal && rootExtends.length > 0 && tsRes.provenance?.textures?.overridden,
    };
  }

  return {
    resolvedTileset: tsRes.resolved,
    resolvedTiles: tilesRes.resolved,
    resolvedGeometry: geoRes.resolved,
    provenance: {
      textures: textureProvenance,
      tiles: tilesRes.provenance,
      geometry: geoRes.provenance,
    },
    cycles: Array.from(new Set([...tsRes.cycles, ...geoRes.cycles, ...tilesRes.cycles])),
    missing: Array.from(new Set([...tsRes.missing, ...geoRes.missing, ...tilesRes.missing])),
  };
}

/**
 * Computes unified cross-file diagnostics for a TilesetBundle.
 * @param {{
 *   tileset: Record<string, any>,
 *   tiles: Record<string, Array<any>>,
 *   geometry: Record<string, any>,
 *   cycles?: string[],
 *   missing?: string[],
 * }} state
 * @returns {Array<{
 *   id: string,
 *   severity: 'error' | 'warning',
 *   scope: 'atlas' | 'geometry' | 'tiles' | 'inheritance',
 *   target: string,
 *   message: string,
 * }>}
 */
export function computeBundleDiagnostics({ tileset, tiles, geometry, cycles = [], missing = [] }) {
  const issues = [];
  const textures = tileset?.textures || {};
  const tileSize = Math.max(1, Math.trunc(Number(tileset?.tileSize)) || 16);
  const sheetW = Math.max(1, Number(tileset?.sheetSize?.[0]) || tileSize);
  const sheetH = Math.max(1, Number(tileset?.sheetSize?.[1]) || tileSize);
  const cols = Math.max(1, Math.floor(sheetW / tileSize));
  const rows = Math.max(1, Math.floor(sheetH / tileSize));

  // Inheritance diagnostics
  for (const c of cycles) {
    issues.push({
      id: `cycle:${c}`,
      severity: 'error',
      scope: 'inheritance',
      target: c,
      message: `Circular extends reference detected for "${c}".`,
    });
  }
  for (const m of missing) {
    issues.push({
      id: `missing-parent:${m}`,
      severity: 'warning',
      scope: 'inheritance',
      target: m,
      message: `Extended parent pack "${m}" could not be found in this project.`,
    });
  }

  // Atlas diagnostics
  const seenCells = new Map();
  for (const [name, pos] of Object.entries(textures)) {
    if (
      !Array.isArray(pos) ||
      pos.length < 2 ||
      !Number.isInteger(pos[0]) ||
      !Number.isInteger(pos[1])
    ) {
      issues.push({
        id: `atlas-malformed:${name}`,
        severity: 'error',
        scope: 'atlas',
        target: name,
        message: `Texture "${name}" has malformed atlas coordinates.`,
      });
      continue;
    }
    if (pos[0] < 0 || pos[1] < 0 || pos[0] >= cols || pos[1] >= rows) {
      issues.push({
        id: `atlas-oob:${name}`,
        severity: 'error',
        scope: 'atlas',
        target: name,
        message: `Texture "${name}" (${pos[0]}, ${pos[1]}) lies outside ${cols}×${rows} sheet.`,
      });
    }
    const key = `${pos[0]},${pos[1]}`;
    if (seenCells.has(key)) {
      issues.push({
        id: `atlas-dup:${name}`,
        severity: 'warning',
        scope: 'atlas',
        target: name,
        message: `Texture "${name}" shares cell (${pos[0]}, ${pos[1]}) with "${seenCells.get(key)}".`,
      });
    } else {
      seenCells.set(key, name);
    }
  }

  // Geometry diagnostics
  for (const [shapeName, shape] of Object.entries(geometry || {})) {
    const vCount = Array.isArray(shape?.vertices) ? shape.vertices.length : 0;
    const sCount = Array.isArray(shape?.surfaces) ? shape.surfaces.length : 0;
    if (vCount === 0) {
      issues.push({
        id: `geo-empty:${shapeName}`,
        severity: 'warning',
        scope: 'geometry',
        target: shapeName,
        message: `Geometry "${shapeName}" has no triangles.`,
      });
    } else if (sCount !== vCount) {
      issues.push({
        id: `geo-uv-mismatch:${shapeName}`,
        severity: 'error',
        scope: 'geometry',
        target: shapeName,
        message: `Geometry "${shapeName}" has ${vCount} triangles but ${sCount} UV surfaces.`,
      });
    }
  }

  // Tile referential integrity diagnostics
  for (const [tileName, arr] of Object.entries(tiles || {})) {
    if (!Array.isArray(arr) || arr.length < 3) {
      issues.push({
        id: `tile-empty:${tileName}`,
        severity: 'warning',
        scope: 'tiles',
        target: tileName,
        message: `Tile "${tileName}" has no valid geometry layers.`,
      });
      continue;
    }
    let i = 0;
    let layerIdx = 0;
    while (i + 2 < arr.length) {
      const geomName = arr[i];
      const texName = arr[i + 1];
      if (geomName && !(geomName in (geometry || {}))) {
        issues.push({
          id: `tile-missing-geo:${tileName}:${layerIdx}`,
          severity: 'error',
          scope: 'tiles',
          target: tileName,
          message: `Tile "${tileName}" layer ${layerIdx + 1} references missing geometry "${geomName}".`,
        });
      }
      if (texName && !(texName in textures)) {
        issues.push({
          id: `tile-missing-tex:${tileName}:${layerIdx}`,
          severity: 'error',
          scope: 'tiles',
          target: tileName,
          message: `Tile "${tileName}" layer ${layerIdx + 1} references missing texture "${texName}".`,
        });
      }
      i += 3;
      if (
        i < arr.length &&
        typeof arr[i] === 'number' &&
        (i + 1 >= arr.length || typeof arr[i + 1] !== 'string')
      ) {
        i += 1;
      }
      layerIdx += 1;
    }
  }

  return issues;
}
