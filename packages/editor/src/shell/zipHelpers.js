export const DEFAULT_PROJECT_MANIFEST = {
  title: 'Untitled Game',
  version: '1.0.0',
  initialZones: ['battle'],
  maps: ['battle'],
  modes: ['battle'],
};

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

export const stripMapSidecars = mapObj => {
  if (!mapObj || typeof mapObj !== 'object') return {};
  const rest = { ...mapObj };
  delete rest.cells;
  delete rest.heights;
  delete rest.attributes;
  return rest;
};

/**
 * Light schema bridge: engine/map store colors as 0-255 with `density`;
 * LightEditor works in 0-1 colors with `intensity`/`radius`.
 */
export const toLightEditor = light => {
  const source = light && typeof light === 'object' ? light : {};
  return {
    ...source,
    color: Array.isArray(source.color)
      ? source.color.map(v => (Number(v) > 1 ? Number(v) / 255 : Number(v)))
      : [1, 1, 1],
    intensity:
      typeof source.intensity === 'number'
        ? source.intensity
        : typeof source.density === 'number'
          ? source.density
          : 1,
    radius: typeof source.radius === 'number' ? source.radius : 10,
  };
};

export const toMapLight = (light, baseLight = null) => {
  const { intensity, ...rest } = light || {};
  const merged = { ...(baseLight || {}), ...rest };
  let color = merged.color;
  if (Array.isArray(light?.color)) {
    color = light.color.map(v => Math.round(Number(v) <= 1 ? Number(v) * 255 : Number(v)));
  } else if (!Array.isArray(color)) {
    color = [255, 255, 255];
  }
  return {
    ...merged,
    color,
    density:
      typeof intensity === 'number'
        ? intensity
        : typeof merged.density === 'number'
          ? merged.density
          : 1,
  };
};
