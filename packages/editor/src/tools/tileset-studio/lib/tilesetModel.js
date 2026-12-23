import { clamp as clampNum } from 'pixospritz-math';
import { listPixelVfx } from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';

/**
 * Clamps the value.
 * @param {*} value - Value.
 * @param {number} min - Min.
 * @param {number} max - Max.
 * @returns {number}
 */
export const clamp = (value, min, max) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return clampNum(Math.trunc(n), min, max);
};

/**
 * "3 layers · FLOOR, WALL" — a compact summary of a tile's geometry stack.
 * @param {*} tileDef - Tile def.
 * @returns {string}
 */
export function tileLayersLabel(tileDef) {
  if (!Array.isArray(tileDef)) return '';
  const names = [];
  for (let i = 0; i < tileDef.length; i += 3) if (tileDef[i]) names.push(tileDef[i]);
  const n = names.length;
  return `${n} layer${n === 1 ? '' : 's'} \u00b7 ${names.join(', ')}`;
}

export const TERRAIN_FLAGS = [
  'solid',
  'water',
  'hazard',
  'stairs',
  'noEntry',
  'preserveHeightOnWalk',
];
export const BASE_EMITTER_PRESETS = [
  'fountain',
  'fireflies',
  'embers',
  'petals',
  'pollen',
  'sparks',
  'water',
];
export const EMITTER_PRESETS = Array.from(
  new Set([
    ...BASE_EMITTER_PRESETS,
    ...(typeof listPixelVfx === 'function' ? listPixelVfx().map(v => v.id) : []),
  ])
);

/**
 * Atomically rename a texture key across all dependent tileset maps
 * (textures, animations, sideTextures, tileMetadata, emissive, tileLights, tileEmitters).
 * @param {*} current - Current.
 * @param {*} from - From.
 * @param {*} clean - Clean.
 * @returns {{ textures: Record<string, any> }}
 */
export function renameTextureInTileset(current, from, clean) {
  if (!current?.textures?.[from] || !clean || clean === from || clean in current.textures) {
    return current;
  }

  const nextTextures = {};
  for (const [k, v] of Object.entries(current.textures)) {
    nextTextures[k === from ? clean : k] = v;
  }

  const migrateKeyedMap = map => {
    if (!map || typeof map !== 'object') return map;
    if (!(from in map)) return map;
    const out = {};
    for (const [k, v] of Object.entries(map)) {
      out[k === from ? clean : k] = v;
    }
    return out;
  };

  let nextAnimations = current.animations;
  if (current.animations && typeof current.animations === 'object') {
    nextAnimations = {};
    for (const [animKey, animVal] of Object.entries(current.animations)) {
      const targetKey = animKey === from ? clean : animKey;
      if (Array.isArray(animVal)) {
        nextAnimations[targetKey] = animVal.map(t => (t === from ? clean : t));
      } else if (animVal && typeof animVal === 'object') {
        nextAnimations[targetKey] = {
          ...animVal,
          ...(Array.isArray(animVal.frames)
            ? { frames: animVal.frames.map(t => (t === from ? clean : t)) }
            : {}),
        };
      } else {
        nextAnimations[targetKey] = animVal;
      }
    }
  }

  let nextSideTextures = current.sideTextures;
  if (current.sideTextures && typeof current.sideTextures === 'object') {
    nextSideTextures = {};
    for (const [k, v] of Object.entries(current.sideTextures)) {
      nextSideTextures[k === from ? clean : k] = v === from ? clean : v;
    }
  }

  const nextTileMetadata = migrateKeyedMap(current.tileMetadata);
  const nextEmissive = migrateKeyedMap(current.emissive);
  const nextWetness = migrateKeyedMap(current.wetness);
  const nextReflectiveness = migrateKeyedMap(current.reflectiveness);
  const nextTileLights = migrateKeyedMap(current.tileLights);
  const nextTileEmitters = migrateKeyedMap(current.tileEmitters);

  return {
    ...current,
    textures: nextTextures,
    ...(nextAnimations !== undefined ? { animations: nextAnimations } : {}),
    ...(nextSideTextures !== undefined ? { sideTextures: nextSideTextures } : {}),
    ...(nextTileMetadata !== undefined ? { tileMetadata: nextTileMetadata } : {}),
    ...(nextEmissive !== undefined ? { emissive: nextEmissive } : {}),
    ...(nextWetness !== undefined ? { wetness: nextWetness } : {}),
    ...(nextReflectiveness !== undefined ? { reflectiveness: nextReflectiveness } : {}),
    ...(nextTileLights !== undefined ? { tileLights: nextTileLights } : {}),
    ...(nextTileEmitters !== undefined ? { tileEmitters: nextTileEmitters } : {}),
  };
}
