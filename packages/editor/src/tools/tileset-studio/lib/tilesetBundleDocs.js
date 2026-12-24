/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Pure document normalization, wrapping, splitting, and reference-rewriting helpers
 * for `TilesetBundle` (`tileset.json`, `tiles.json`, `geometry.json`).
 */

import { normalizeExtendsList } from 'pixospritz-core/engine/utils/extendsMerge.js';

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
export function renameObjectKey(obj, from, to) {
  if (!obj || typeof obj !== 'object' || !(from in obj)) return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k === from ? to : k] = v;
  }
  return out;
}
