/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – TilesetBundle
 * Unified atomic state model for a Tileset unit (`tileset.json` + `tiles.json` +
 * `geometry.json` + atlas image + resolved `extends` inheritance).
 *
 * Guarantees:
 *  - Single CommandHistory undo/redo stack spanning all 3 files.
 *  - Atomic cross-file refactoring (renaming a geometry brick or texture cascades
 *    cleanly into `tiles.json` and all dependent tileset maps in one undoable step).
 *  - Recursive `extends` resolution with per-key provenance (`local` vs parent pack)
 *    plus 1-click local override & revert.
 *  - Unified cross-file diagnostics across atlas, geometry bricks, and composite tiles.
 */

import { CommandHistory } from '../../core/commands/history.js';
import {
  mergeChildOverParent,
  normalizeExtendsList,
  resolveExtendsWithProvenance,
} from 'pixospritz-core/engine/utils/extendsMerge.js';
import { renameTextureInTileset } from '../tileset-editor/tilesetModel.js';

/**
 * Unwraps either a raw geometry dictionary or a `{ geometry: {...}, ...meta }` wrapper.
 * @param {Record<string, any> | null | undefined} raw
 * @returns {{ shapes: Record<string, any>, meta: Record<string, any> | null, extendsList: string[] }}
 */
export function unwrapGeometryDoc(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { shapes: {}, meta: null, extendsList: [] };
  }
  const extendsList = normalizeExtendsList(raw.extends);
  if (raw.geometry && typeof raw.geometry === 'object' && !Array.isArray(raw.geometry)) {
    const meta = { ...raw };
    delete meta.geometry;
    return { shapes: structuredClone(raw.geometry), meta, extendsList };
  }
  const shapes = {};
  const meta = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'extends') {
      meta.extends = v;
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      shapes[k] = structuredClone(v);
    } else {
      meta[k] = v;
    }
  }
  return {
    shapes,
    meta: Object.keys(meta).length > 0 ? meta : null,
    extendsList,
  };
}

/**
 * Re-wraps a geometry shapes map back into its original document shape.
 * @param {Record<string, any>} shapes
 * @param {Record<string, any> | null} meta
 * @returns {Record<string, any>}
 */
export function wrapGeometryDoc(shapes, meta) {
  if (!meta) return structuredClone(shapes);
  if ('geometry' in meta || Object.keys(meta).some(k => k !== 'extends')) {
    return { ...structuredClone(meta), geometry: structuredClone(shapes) };
  }
  return { ...structuredClone(meta), ...structuredClone(shapes) };
}

/**
 * Splits a `tiles.json` object into array tile definitions and non-array metadata
 * (such as `extends` and `tileProperties`).
 * @param {Record<string, any> | null | undefined} raw
 * @returns {{ defs: Record<string, Array<any>>, meta: Record<string, any> }}
 */
export function splitTilesDoc(raw) {
  const defs = {};
  const meta = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      if (Array.isArray(v)) defs[k] = structuredClone(v);
      else meta[k] = structuredClone(v);
    }
  }
  return { defs, meta };
}

/**
 * Re-combines tile definitions and metadata into a `tiles.json` payload.
 * @param {Record<string, Array<any>>} defs
 * @param {Record<string, any>} meta
 * @returns {Record<string, any>}
 */
export function joinTilesDoc(defs, meta) {
  return { ...structuredClone(meta || {}), ...structuredClone(defs || {}) };
}

/**
 * Normalizes a tile/geometry identifier to SCREAMING_SNAKE_CASE.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeIdentifier(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
}

/**
 * Rewrites a geometry or texture reference inside every triplet of `tilesDefs`.
 * Triplet layout: `[geometryName, textureName, zOffset, (optional numeric flag)]`.
 * @param {Record<string, Array<any>>} tilesDefs
 * @param {'geometry' | 'texture'} slot
 * @param {string} from
 * @param {string} to
 * @returns {{ nextDefs: Record<string, Array<any>>, touchedTiles: string[] }}
 */
export function rewriteTileReferences(tilesDefs, slot, from, to) {
  const nextDefs = {};
  const touchedTiles = [];
  const offset = slot === 'geometry' ? 0 : 1;

  for (const [tileName, arr] of Object.entries(tilesDefs || {})) {
    if (!Array.isArray(arr)) {
      nextDefs[tileName] = arr;
      continue;
    }
    const copy = [...arr];
    let changed = false;
    let i = 0;
    while (i < copy.length) {
      if (copy[i + offset] === from) {
        copy[i + offset] = to;
        changed = true;
      }
      i += 3;
      if (
        i < copy.length &&
        typeof copy[i] === 'number' &&
        (i + 1 >= copy.length || typeof copy[i + 1] !== 'string')
      ) {
        i += 1;
      }
    }
    if (changed) touchedTiles.push(tileName);
    nextDefs[tileName] = copy;
  }

  return { nextDefs, touchedTiles };
}

/**
 * Migrates a key inside a plain object map if present.
 * @param {Record<string, any> | undefined} obj
 * @param {string} from
 * @param {string} to
 * @returns {Record<string, any> | undefined}
 */
function renameObjectKey(obj, from, to) {
  if (!obj || typeof obj !== 'object' || !(from in obj)) return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k === from ? to : k] = v;
  }
  return out;
}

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

/**
 * Atomic controller for a consolidated Tileset unit (`tileset.json`, `tiles.json`, `geometry.json`).
 * Manages local state, inherited state, single CommandHistory undo/redo, dirty tracking,
 * cross-file atomic refactors, and unified diagnostics.
 */
export class TilesetBundle {
  /**
   * @param {{
   *   dirPath: string,
   *   tileset?: Record<string, any>,
   *   tiles?: Record<string, any>,
   *   geometry?: Record<string, any>,
   *   inherited?: {
   *     tileset?: Record<string, any>,
   *     tiles?: Record<string, Array<any>>,
   *     geometry?: Record<string, any>,
   *     provenance?: { textures?: Record<string, any>, tiles?: Record<string, any>, geometry?: Record<string, any> },
   *     cycles?: string[],
   *     missing?: string[],
   *   },
   *   history?: CommandHistory,
   * }} options
   */
  constructor({
    dirPath = '',
    tileset = {},
    tiles = {},
    geometry = {},
    inherited = {},
    history = null,
  } = {}) {
    this.dirPath = String(dirPath || '').replace(/\/+$/, '');
    this.tileset = { textures: {}, ...structuredClone(tileset || {}) };
    const split = splitTilesDoc(tiles);
    this.tileDefs = split.defs;
    this.tileMeta = split.meta;

    const unwrapped = unwrapGeometryDoc(geometry);
    this.geometryShapes = unwrapped.shapes;
    this.geometryMeta = unwrapped.meta;

    this.inheritedTileset = structuredClone(inherited.tileset || {});
    this.inheritedTiles = structuredClone(inherited.tiles || {});
    this.inheritedGeometry = structuredClone(inherited.geometry || {});
    this.cycles = [...(inherited.cycles || [])];
    this.missing = [...(inherited.missing || [])];

    this.history = history || new CommandHistory();
    this.dirtyFiles = { tileset: false, tiles: false, geometry: false };
    this.listeners = new Set();
  }

  /** @returns {{ tileset: string, tiles: string, geometry: string }} */
  get paths() {
    const prefix = this.dirPath ? `${this.dirPath}/` : '';
    return {
      tileset: `${prefix}tileset.json`,
      tiles: `${prefix}tiles.json`,
      geometry: `${prefix}geometry.json`,
    };
  }

  /** @returns {boolean} */
  get isDirty() {
    return Boolean(this.dirtyFiles.tileset || this.dirtyFiles.tiles || this.dirtyFiles.geometry);
  }

  /** @returns {Record<string, any>} Effective resolved tileset (inherited + local overrides) */
  get resolvedTileset() {
    return mergeChildOverParent(this.inheritedTileset, this.tileset);
  }

  /** @returns {Record<string, Array<any>>} Effective resolved tiles (inherited + local overrides) */
  get resolvedTiles() {
    return { ...this.inheritedTiles, ...this.tileDefs };
  }

  /** @returns {Record<string, any>} Effective resolved geometry bricks (inherited + local overrides) */
  get resolvedGeometry() {
    return { ...this.inheritedGeometry, ...this.geometryShapes };
  }

  /**
   * Returns provenance status for a given item key (`'local' | 'override' | 'inherited'`).
   * @param {'geometry' | 'tile' | 'texture'} kind
   * @param {string} name
   * @returns {'local' | 'override' | 'inherited' | 'missing'}
   */
  getOrigin(kind, name) {
    if (kind === 'geometry') {
      const inLocal = name in this.geometryShapes;
      const inParent = name in this.inheritedGeometry;
      if (inLocal && inParent) return 'override';
      if (inLocal) return 'local';
      if (inParent) return 'inherited';
      return 'missing';
    }
    if (kind === 'tile') {
      const inLocal = name in this.tileDefs;
      const inParent = name in this.inheritedTiles;
      if (inLocal && inParent) return 'override';
      if (inLocal) return 'local';
      if (inParent) return 'inherited';
      return 'missing';
    }
    const inLocal = name in (this.tileset?.textures || {});
    const inParent = name in (this.inheritedTileset?.textures || {});
    if (inLocal && inParent) return 'override';
    if (inLocal) return 'local';
    if (inParent) return 'inherited';
    return 'missing';
  }

  /**
   * Subscribe to any state change (edits, undo, redo, save).
   * @param {Function} fn
   * @returns {Function}
   */
  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    for (const fn of [...this.listeners]) fn(this);
  }

  /**
   * Executes an undoable mutation spanning one or more of the 3 bundle files.
   * @param {{
   *   label: string,
   *   files: Array<'tileset' | 'tiles' | 'geometry'>,
   *   apply: () => void,
   *   revert: () => void,
   * }} op
   */
  _commit({ label, files, apply, revert }) {
    const prevDirty = { ...this.dirtyFiles };
    const markDirty = () => {
      for (const f of files) this.dirtyFiles[f] = true;
    };

    this.history.push(
      {
        label,
        redo: () => {
          apply();
          markDirty();
          this._emit();
        },
        undo: () => {
          revert();
          this.dirtyFiles = { ...prevDirty };
          for (const f of files) {
            // Keep dirty if history still differs from saved baseline; simple conservative mark:
            if (this.history.canUndo) this.dirtyFiles[f] = true;
          }
          this._emit();
        },
      },
      { apply: true }
    );
  }

  /**
   * Atomically renames a texture key in `tileset.json` and cascades into every tile in `tiles.json`.
   * @param {string} from
   * @param {string} rawTo
   * @returns {{ ok: boolean, error?: string, touchedTiles?: string[] }}
   */
  renameTexture(from, rawTo) {
    const to = String(rawTo || '').trim();
    if (!from || !to || from === to) return { ok: false, error: 'Invalid texture name.' };
    if (!(from in (this.tileset.textures || {}))) {
      return { ok: false, error: `Texture "${from}" does not exist locally.` };
    }
    if (to in (this.tileset.textures || {})) {
      return { ok: false, error: `Texture "${to}" already exists.` };
    }

    const beforeTileset = structuredClone(this.tileset);
    const beforeTiles = structuredClone(this.tileDefs);
    const afterTileset = renameTextureInTileset(beforeTileset, from, to);
    const { nextDefs: afterTiles, touchedTiles } = rewriteTileReferences(
      beforeTiles,
      'texture',
      from,
      to
    );

    const files = touchedTiles.length > 0 ? ['tileset', 'tiles'] : ['tileset'];
    this._commit({
      label: `Rename texture "${from}" → "${to}"`,
      files,
      apply: () => {
        this.tileset = structuredClone(afterTileset);
        this.tileDefs = structuredClone(afterTiles);
      },
      revert: () => {
        this.tileset = structuredClone(beforeTileset);
        this.tileDefs = structuredClone(beforeTiles);
      },
    });
    return { ok: true, touchedTiles };
  }

  /**
   * Atomically renames a geometry brick in `geometry.json` and cascades into `tiles.json`.
   * @param {string} from
   * @param {string} rawTo
   * @returns {{ ok: boolean, error?: string, touchedTiles?: string[] }}
   */
  renameGeometry(from, rawTo) {
    const to = normalizeIdentifier(rawTo);
    if (!from || !to || from === to) return { ok: false, error: 'Invalid geometry name.' };
    if (!(from in this.geometryShapes)) {
      return { ok: false, error: `Geometry "${from}" does not exist locally.` };
    }
    if (to in this.geometryShapes) {
      return { ok: false, error: `Geometry "${to}" already exists.` };
    }

    const beforeGeo = structuredClone(this.geometryShapes);
    const beforeTiles = structuredClone(this.tileDefs);
    const afterGeo = renameObjectKey(beforeGeo, from, to);
    const { nextDefs: afterTiles, touchedTiles } = rewriteTileReferences(
      beforeTiles,
      'geometry',
      from,
      to
    );

    const files = touchedTiles.length > 0 ? ['geometry', 'tiles'] : ['geometry'];
    this._commit({
      label: `Rename geometry "${from}" → "${to}"`,
      files,
      apply: () => {
        this.geometryShapes = structuredClone(afterGeo);
        this.tileDefs = structuredClone(afterTiles);
      },
      revert: () => {
        this.geometryShapes = structuredClone(beforeGeo);
        this.tileDefs = structuredClone(beforeTiles);
      },
    });
    return { ok: true, touchedTiles };
  }

  /**
   * Atomically renames a composite tile across `tiles.json`, `tileProperties`, and `tileset.tileMetadata`.
   * @param {string} from
   * @param {string} rawTo
   * @returns {{ ok: boolean, error?: string }}
   */
  renameTile(from, rawTo) {
    const to = normalizeIdentifier(rawTo);
    if (!from || !to || from === to) return { ok: false, error: 'Invalid tile name.' };
    if (!(from in this.tileDefs)) return { ok: false, error: `Tile "${from}" not found locally.` };
    if (to in this.tileDefs) return { ok: false, error: `Tile "${to}" already exists.` };

    const beforeDefs = structuredClone(this.tileDefs);
    const beforeMeta = structuredClone(this.tileMeta);
    const beforeTileset = structuredClone(this.tileset);

    const afterDefs = renameObjectKey(beforeDefs, from, to);
    const afterMeta = structuredClone(beforeMeta);
    if (afterMeta.tileProperties && from in afterMeta.tileProperties) {
      afterMeta.tileProperties = renameObjectKey(afterMeta.tileProperties, from, to);
    }

    const afterTileset = structuredClone(beforeTileset);
    const tilesetTouched = Boolean(afterTileset.tileMetadata && from in afterTileset.tileMetadata);
    if (tilesetTouched) {
      afterTileset.tileMetadata = renameObjectKey(afterTileset.tileMetadata, from, to);
    }

    this._commit({
      label: `Rename tile "${from}" → "${to}"`,
      files: tilesetTouched ? ['tiles', 'tileset'] : ['tiles'],
      apply: () => {
        this.tileDefs = structuredClone(afterDefs);
        this.tileMeta = structuredClone(afterMeta);
        this.tileset = structuredClone(afterTileset);
      },
      revert: () => {
        this.tileDefs = structuredClone(beforeDefs);
        this.tileMeta = structuredClone(beforeMeta);
        this.tileset = structuredClone(beforeTileset);
      },
    });
    return { ok: true };
  }

  /**
   * Materializes an inherited geometry brick or tile into the local file so it can be edited.
   * @param {'geometry' | 'tile'} kind
   * @param {string} name
   * @returns {{ ok: boolean, error?: string }}
   */
  overrideInherited(kind, name) {
    if (kind === 'geometry') {
      if (!(name in this.inheritedGeometry)) {
        return { ok: false, error: `Inherited geometry "${name}" not found.` };
      }
      if (name in this.geometryShapes) return { ok: true };
      const before = structuredClone(this.geometryShapes);
      const after = { ...before, [name]: structuredClone(this.inheritedGeometry[name]) };
      this._commit({
        label: `Override inherited geometry "${name}"`,
        files: ['geometry'],
        apply: () => {
          this.geometryShapes = structuredClone(after);
        },
        revert: () => {
          this.geometryShapes = structuredClone(before);
        },
      });
      return { ok: true };
    }

    if (!(name in this.inheritedTiles)) {
      return { ok: false, error: `Inherited tile "${name}" not found.` };
    }
    if (name in this.tileDefs) return { ok: true };
    const before = structuredClone(this.tileDefs);
    const after = { ...before, [name]: structuredClone(this.inheritedTiles[name]) };
    this._commit({
      label: `Override inherited tile "${name}"`,
      files: ['tiles'],
      apply: () => {
        this.tileDefs = structuredClone(after);
      },
      revert: () => {
        this.tileDefs = structuredClone(before);
      },
    });
    return { ok: true };
  }

  /**
   * Removes a local override so the item falls back to its inherited parent definition.
   * @param {'geometry' | 'tile'} kind
   * @param {string} name
   * @returns {{ ok: boolean, error?: string }}
   */
  revertLocalOverride(kind, name) {
    if (kind === 'geometry') {
      if (!(name in this.geometryShapes) || !(name in this.inheritedGeometry)) {
        return { ok: false, error: `"${name}" is not a local override of an inherited geometry.` };
      }
      const before = structuredClone(this.geometryShapes);
      const after = { ...before };
      delete after[name];
      this._commit({
        label: `Revert geometry "${name}" to inherited`,
        files: ['geometry'],
        apply: () => {
          this.geometryShapes = structuredClone(after);
        },
        revert: () => {
          this.geometryShapes = structuredClone(before);
        },
      });
      return { ok: true };
    }

    if (!(name in this.tileDefs) || !(name in this.inheritedTiles)) {
      return { ok: false, error: `"${name}" is not a local override of an inherited tile.` };
    }
    const before = structuredClone(this.tileDefs);
    const after = { ...before };
    delete after[name];
    this._commit({
      label: `Revert tile "${name}" to inherited`,
      files: ['tiles'],
      apply: () => {
        this.tileDefs = structuredClone(after);
      },
      revert: () => {
        this.tileDefs = structuredClone(before);
      },
    });
    return { ok: true };
  }

  /**
   * Lists every tile that references a given geometry brick or texture.
   * @param {'geometry' | 'texture'} kind
   * @param {string} name
   * @returns {string[]}
   */
  getImpactReport(kind, name) {
    const { touchedTiles } = rewriteTileReferences(this.resolvedTiles, kind, name, name);
    return touchedTiles;
  }

  /**
   * 1-click creation of a composite tile from a geometry brick + texture.
   * @param {{ name?: string, geometry: string, texture: string, zOffset?: number }} params
   * @returns {{ ok: boolean, tileName?: string, error?: string }}
   */
  createTileFromSelection({ name = '', geometry, texture, zOffset = 0 }) {
    if (!geometry || !texture) {
      return { ok: false, error: 'Both geometry and texture are required.' };
    }
    const base = normalizeIdentifier(name || texture);
    let candidate = base || 'TILE';
    let suffix = 2;
    while (candidate in this.resolvedTiles) {
      candidate = `${base || 'TILE'}_${suffix++}`;
    }

    const before = structuredClone(this.tileDefs);
    const after = { ...before, [candidate]: [geometry, texture, Number(zOffset) || 0] };
    this._commit({
      label: `Create tile "${candidate}"`,
      files: ['tiles'],
      apply: () => {
        this.tileDefs = structuredClone(after);
      },
      revert: () => {
        this.tileDefs = structuredClone(before);
      },
    });
    return { ok: true, tileName: candidate };
  }

  /**
   * Updates the local tileset object via a pure updater function.
   * @param {string} label
   * @param {(current: Record<string, any>) => Record<string, any>} updater
   */
  updateTileset(label, updater) {
    const before = structuredClone(this.tileset);
    const after = structuredClone(updater(structuredClone(before)));
    this._commit({
      label,
      files: ['tileset'],
      apply: () => {
        this.tileset = structuredClone(after);
      },
      revert: () => {
        this.tileset = structuredClone(before);
      },
    });
  }

  /**
   * Updates the local geometry shapes dictionary via a pure updater function.
   * @param {string} label
   * @param {(current: Record<string, any>) => Record<string, any>} updater
   */
  updateGeometry(label, updater) {
    const before = structuredClone(this.geometryShapes);
    const after = structuredClone(updater(structuredClone(before)));
    this._commit({
      label,
      files: ['geometry'],
      apply: () => {
        this.geometryShapes = structuredClone(after);
      },
      revert: () => {
        this.geometryShapes = structuredClone(before);
      },
    });
  }

  /**
   * Updates local tile definitions (and optional tileMeta) via a pure updater function.
   * @param {string} label
   * @param {(current: { defs: Record<string, Array<any>>, meta: Record<string, any> }) => { defs: Record<string, Array<any>>, meta?: Record<string, any> }} updater
   */
  updateTiles(label, updater) {
    const beforeDefs = structuredClone(this.tileDefs);
    const beforeMeta = structuredClone(this.tileMeta);
    const result = updater({
      defs: structuredClone(beforeDefs),
      meta: structuredClone(beforeMeta),
    });
    const afterDefs = structuredClone(result.defs ?? beforeDefs);
    const afterMeta = structuredClone(result.meta ?? beforeMeta);

    this._commit({
      label,
      files: ['tiles'],
      apply: () => {
        this.tileDefs = structuredClone(afterDefs);
        this.tileMeta = structuredClone(afterMeta);
      },
      revert: () => {
        this.tileDefs = structuredClone(beforeDefs);
        this.tileMeta = structuredClone(beforeMeta);
      },
    });
  }

  /** @returns {boolean} */
  undo() {
    return this.history.undo();
  }

  /** @returns {boolean} */
  redo() {
    return this.history.redo();
  }

  /** @returns {Array<Record<string, any>>} */
  getDiagnostics() {
    return computeBundleDiagnostics({
      tileset: this.resolvedTileset,
      tiles: this.resolvedTiles,
      geometry: this.resolvedGeometry,
      cycles: this.cycles,
      missing: this.missing,
    });
  }

  /**
   * Serializes the 3 local JSON documents.
   * @returns {{ tileset: Record<string, any>, tiles: Record<string, any>, geometry: Record<string, any> }}
   */
  serialize() {
    return {
      tileset: structuredClone(this.tileset),
      tiles: joinTilesDoc(this.tileDefs, this.tileMeta),
      geometry: wrapGeometryDoc(this.geometryShapes, this.geometryMeta),
    };
  }

  /**
   * Saves only dirty files in one atomic pass via the supplied `writeFile(path, jsonString)` callback.
   * @param {(path: string, content: string) => Promise<void>} writeFile
   * @returns {Promise<{ savedPaths: string[] }>}
   */
  async saveDirtyFiles(writeFile) {
    const payloads = this.serialize();
    const savedPaths = [];
    const targets = [
      ['tileset', this.paths.tileset, payloads.tileset],
      ['tiles', this.paths.tiles, payloads.tiles],
      ['geometry', this.paths.geometry, payloads.geometry],
    ];

    for (const [key, path, payload] of targets) {
      if (!this.dirtyFiles[key]) continue;
      await writeFile(path, JSON.stringify(payload, null, 2));
      savedPaths.push(path);
    }
    this.dirtyFiles = { tileset: false, tiles: false, geometry: false };
    this._emit();
    return { savedPaths };
  }
}
