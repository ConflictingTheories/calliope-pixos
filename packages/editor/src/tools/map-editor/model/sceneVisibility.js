/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Pure scene-layer & per-entity viewport visibility helpers for UnifiedMapEditor.
 *
 * Visibility is strictly editor-only (never persisted into map.json) and produces
 * index-preserving masked arrays (hidden entries become `null`) so renderer,
 * shadow pass, ray-picking, and cell hit-testing skip hidden items without
 * shifting selection indices.
 */

import { isPortalSprite } from '../render/mapWebGLRenderer.js';

export const SCENE_LAYERS = [
  {
    id: 'tiles',
    label: 'Tile Layer',
    color: 'var(--color-brand-secondary)',
    supportsItems: false,
    supportsMarkers: false,
  },
  {
    id: 'objects',
    label: '3D Objects',
    color: 'var(--color-info-text)',
    supportsItems: true,
    supportsMarkers: true,
    editorMode: 'objects',
  },
  {
    id: 'sprites',
    label: 'Sprites',
    color: 'var(--color-success-text)',
    supportsItems: true,
    supportsMarkers: true,
    editorMode: 'sprites',
  },
  {
    id: 'portals',
    label: 'Portals',
    color: 'var(--color-purple)',
    supportsItems: true,
    supportsMarkers: true,
    editorMode: 'portals',
  },
  {
    id: 'animatedTiles',
    label: 'Animated Decor',
    color: 'var(--color-warning-text)',
    supportsItems: true,
    supportsMarkers: true,
    editorMode: 'animatedTiles',
  },
  {
    id: 'lights',
    label: 'Lights',
    color: 'var(--px-ember-bright)',
    supportsItems: true,
    supportsMarkers: true,
    editorMode: 'lights',
  },
  {
    id: 'effects',
    label: 'Effects & Volumes',
    color: 'var(--color-brand-accent)',
    supportsItems: false,
    supportsMarkers: true,
  },
];

export const DEFAULT_LAYER_VISIBILITY = Object.freeze({
  tiles: true,
  objects: true,
  sprites: true,
  portals: true,
  animatedTiles: true,
  lights: true,
  effects: true,
});

export const DEFAULT_MARKER_VISIBILITY = Object.freeze({
  objects: true,
  sprites: true,
  portals: true,
  animatedTiles: true,
  lights: true,
  effects: true,
});

/**
 * Builds a stable editor-session visibility key for an individual placed entity.
 * @param {string} layerId
 * @param {number} index
 * @param {Record<string, any>} [item]
 * @returns {string}
 */
export function makeEntityVisKey(layerId, index, item = null) {
  const idPart = item && typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
  return idPart ? `${layerId}:id:${idPart}:${index}` : `${layerId}:idx:${index}`;
}

/**
 * Returns true if an individual entity is visible given its layer visibility
 * and the per-entity hidden key set.
 * @param {string} layerId
 * @param {number} index
 * @param {Record<string, any>|null} item
 * @param {Record<string, boolean>} layerVisibility
 * @param {Set<string>} hiddenEntityKeys
 * @returns {boolean}
 */
export function isEntityVisible(layerId, index, item, layerVisibility, hiddenEntityKeys) {
  if (!item) return false;
  if (layerVisibility?.[layerId] === false) return false;
  if (!hiddenEntityKeys || hiddenEntityKeys.size === 0) return true;
  return !hiddenEntityKeys.has(makeEntityVisKey(layerId, index, item));
}

/**
 * Produces index-preserving arrays where hidden items are replaced with `null`.
 * Keeping original indices ensures selection indices (`selectedSprite`,
 * `selectedObject`, `selectedLight`) and ray-picked indices remain 1-to-1 with
 * the underlying map arrays.
 * @param {{
 *   sprites: Array<any>,
 *   objects: Array<any>,
 *   animatedTiles: Array<any>,
 *   lights: Array<any>,
 *   emitters?: Array<any>,
 *   decals?: Array<any>,
 *   triggerVolumes?: Array<any>,
 *   reverbZones?: Array<any>,
 *   layerVisibility: Record<string, boolean>,
 *   hiddenEntityKeys: Set<string>,
 * }} params
 */
export function buildVisibleSceneArrays({
  sprites = [],
  objects = [],
  animatedTiles = [],
  lights = [],
  emitters = [],
  decals = [],
  triggerVolumes = [],
  reverbZones = [],
  layerVisibility = DEFAULT_LAYER_VISIBILITY,
  hiddenEntityKeys = new Set(),
}) {
  const visibleSprites = sprites.map((sprite, idx) => {
    if (!sprite) return null;
    const layerId = isPortalSprite(sprite) ? 'portals' : 'sprites';
    return isEntityVisible(layerId, idx, sprite, layerVisibility, hiddenEntityKeys) ? sprite : null;
  });

  const visibleObjects = objects.map((obj, idx) =>
    isEntityVisible('objects', idx, obj, layerVisibility, hiddenEntityKeys) ? obj : null
  );

  const visibleAnimatedTiles = animatedTiles.map((tile, idx) =>
    isEntityVisible('animatedTiles', idx, tile, layerVisibility, hiddenEntityKeys) ? tile : null
  );

  const visibleLights = lights.map((light, idx) =>
    isEntityVisible('lights', idx, light, layerVisibility, hiddenEntityKeys) ? light : null
  );

  const effectsVisible = layerVisibility?.effects !== false;

  return {
    showTiles: layerVisibility?.tiles !== false,
    visibleSprites,
    visibleObjects,
    visibleAnimatedTiles,
    visibleLights,
    visibleEmitters: effectsVisible ? emitters : [],
    visibleDecals: effectsVisible ? decals : [],
    visibleTriggerVolumes: effectsVisible ? triggerVolumes : [],
    visibleReverbZones: effectsVisible ? reverbZones : [],
  };
}

/**
 * Toggles solo isolation for a single layer:
 * - If all other layers are already hidden and `layerId` is visible, restores all layers.
 * - Otherwise hides every layer except `layerId`.
 * @param {Record<string, boolean>} current
 * @param {string} layerId
 * @returns {Record<string, boolean>}
 */
export function toggleSoloLayerVisibility(current, layerId) {
  const keys = Object.keys(DEFAULT_LAYER_VISIBILITY);
  const isAlreadySolo =
    current?.[layerId] !== false && keys.every(k => k === layerId || current?.[k] === false);
  if (isAlreadySolo) {
    return { ...DEFAULT_LAYER_VISIBILITY };
  }
  const next = {};
  for (const k of keys) {
    next[k] = k === layerId;
  }
  return next;
}

/**
 * Counts how many layers and individual items are currently hidden.
 * @param {Record<string, boolean>} layerVisibility
 * @param {Set<string>} hiddenEntityKeys
 * @returns {{ hiddenLayers: number, hiddenEntities: number, totalHidden: number }}
 */
export function countHiddenSceneItems(layerVisibility, hiddenEntityKeys) {
  const hiddenLayers = Object.values(layerVisibility || {}).filter(v => v === false).length;
  const hiddenEntities = hiddenEntityKeys ? hiddenEntityKeys.size : 0;
  return {
    hiddenLayers,
    hiddenEntities,
    totalHidden: hiddenLayers + hiddenEntities,
  };
}
