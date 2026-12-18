import { normalizeZoneLight } from 'pixospritz-core/engine/core/render/LightManager.js';

export const DEFAULT_PROJECT_MANIFEST = {
  title: 'Untitled Game',
  version: '1.0.0',
  initialZones: ['battle'],
  maps: ['battle'],
  modes: ['battle'],
};

/**
 * Gets ZIP entries.
 * @param {*} zipFs - ZIP fs.
 * @returns {Array<any>}
 */
export const getZipEntries = zipFs => {
  if (!zipFs) return [];
  if (typeof zipFs.entries === 'function') return Array.from(zipFs.entries());
  if (Array.isArray(zipFs.entries)) {
    return zipFs.entries.filter(e => e && e !== zipFs.root);
  }
  const list = [];
  const walk = (node, prefix = '') => {
    if (!node?.children) return;
    for (const child of node.children) {
      const fullPath = prefix ? `${prefix}/${child.name}` : child.name;
      if (child.name && !child.name.startsWith('._') && !fullPath.includes('__MACOSX')) {
        if (!child.fullName && !child.directory) child.fullName = fullPath;
        list.push(child);
      }
      if (child.directory) walk(child, fullPath);
    }
  };
  walk(zipFs.root || zipFs);
  return list;
};

/**
 * Executes strip map sidecars.
 * @param {*} mapObj - Map OBJ.
 * @returns {Record<string, any>}
 */
export const stripMapSidecars = mapObj => {
  if (!mapObj || typeof mapObj !== 'object') return {};
  const rest = { ...mapObj };
  delete rest.cells;
  delete rest.heights;
  delete rest.attributes;
  return rest;
};

/**
 * Clamp RGB 0-1 channels produced by `normalizeZoneLight`.
 * @param {number[]} color - Normalized color array.
 * @returns {number[]}
 */
const clampRgb01 = color => color.map(v => Math.max(0, Math.min(1, Number(v) || 0)));

/**
 * Light schema bridge: delegates core RGB/type/intensity/angle normalization
 * to `normalizeZoneLight` from `pixospritz-core` so editor and engine share a
 * single normalization path.
 * @param {PointLight} light - Light.
 * @returns {Record<string, any>}
 */
export const toLightEditor = light => {
  const source = light && typeof light === 'object' ? light : {};
  const norm = normalizeZoneLight(source);
  const radius =
    typeof source.radius === 'number'
      ? source.radius
      : typeof source.range === 'number'
        ? source.range
        : 10;
  return {
    ...source,
    type: norm.type,
    color: clampRgb01(norm.color),
    intensity:
      typeof source.intensity === 'number'
        ? source.intensity
        : typeof norm.density === 'number'
          ? norm.density
          : 1,
    radius,
    range: radius,
    direction: Array.isArray(norm.direction) ? [...norm.direction] : [0, 0, -1],
    angle: norm.angle,
    castShadow: Boolean(source.castShadow),
    flicker:
      source.flicker === true
        ? { speed: 0.14, amount: 0.12 }
        : source.flicker && typeof source.flicker === 'object'
          ? {
              speed: Number(source.flicker.speed) || 0.14,
              amount: Number(source.flicker.amount) || 0.12,
            }
          : null,
    scatteringCoefficients: Array.isArray(norm.scatteringCoefficients)
      ? [...norm.scatteringCoefficients]
      : [0.06, 0.05, 0.04],
  };
};

/**
 * Converts the input to map light.
 * @param {PointLight} light - Light.
 * @param {*} [baseLight] - Base light.
 * @returns {Record<string, any>}
 */
export const toMapLight = (light, baseLight = null) => {
  const merged = { ...(baseLight || {}), ...(light || {}) };
  const norm = normalizeZoneLight({
    ...merged,
    color: Array.isArray(light?.color) ? light.color : merged.color,
  });
  const intensity =
    typeof light?.intensity === 'number'
      ? light.intensity
      : typeof light?.density === 'number'
        ? light.density
        : typeof norm.density === 'number'
          ? norm.density
          : 1;
  const range =
    typeof light?.radius === 'number'
      ? light.radius
      : typeof light?.range === 'number'
        ? light.range
        : typeof merged.range === 'number'
          ? merged.range
          : typeof merged.radius === 'number'
            ? merged.radius
            : 10;

  return {
    ...merged,
    type: norm.type,
    color: clampRgb01(norm.color),
    intensity,
    density: intensity,
    range,
    radius: range,
  };
};
