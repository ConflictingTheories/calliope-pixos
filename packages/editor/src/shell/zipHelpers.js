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
 * Handles strip map sidecars.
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
 * Light schema bridge: canonical `map.schema.json` stores 0-1 RGB `color`,
 * `range`, `intensity`/`density`, `type`, `direction`, `angle`, `castShadow`,
 * `flicker`, and `scatteringCoefficients`. Legacy 0-255 colors and `radius`
 * are normalized on read and serialized back in canonical schema-valid 0-1 RGB.
 * @param {string} color - Color.
 * @returns {number[]}
 */
const normalizeRgb01 = color => {
  if (!Array.isArray(color) || color.length < 3) return [1, 1, 1];
  const nums = color.slice(0, 3).map(v => Number(v) || 0);
  const isByte = nums.some(v => v > 1);
  return nums.map(v => Math.max(0, Math.min(1, isByte ? v / 255 : v)));
};

/**
 * Handles to light editor.
 * @param {PointLight} light - Light.
 * @returns {Record<string, any>}
 */
export const toLightEditor = light => {
  const source = light && typeof light === 'object' ? light : {};
  const radius =
    typeof source.radius === 'number'
      ? source.radius
      : typeof source.range === 'number'
        ? source.range
        : 10;
  return {
    ...source,
    type: source.type || 'point',
    color: normalizeRgb01(source.color),
    intensity:
      typeof source.intensity === 'number'
        ? source.intensity
        : typeof source.density === 'number'
          ? source.density
          : 1,
    radius,
    range: radius,
    direction: Array.isArray(source.direction) ? [...source.direction] : [0, 0, -1],
    angle: typeof source.angle === 'number' ? source.angle : 45,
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
    scatteringCoefficients: Array.isArray(source.scatteringCoefficients)
      ? [...source.scatteringCoefficients]
      : [0.06, 0.05, 0.04],
  };
};

/**
 * Handles to map light.
 * @param {PointLight} light - Light.
 * @param {*} [baseLight] - Base light.
 * @returns {Record<string, any>}
 */
export const toMapLight = (light, baseLight = null) => {
  const merged = { ...(baseLight || {}), ...(light || {}) };
  const color = normalizeRgb01(Array.isArray(light?.color) ? light.color : merged.color);
  const intensity =
    typeof light?.intensity === 'number'
      ? light.intensity
      : typeof light?.density === 'number'
        ? light.density
        : typeof merged.intensity === 'number'
          ? merged.intensity
          : typeof merged.density === 'number'
            ? merged.density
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
    type: merged.type || 'point',
    color,
    intensity,
    density: intensity,
    range,
    radius: range,
  };
};
