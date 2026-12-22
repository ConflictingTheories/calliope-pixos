/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – Map document adapter
 * The map document model, extracted from
 * UnifiedMapEditor.jsx.  Parsing, normalization, serialization and
 * semantic checks live here — framework-free and testable.  The
 * adapter handles the editor's three-file map layout:
 * map.json     metadata (tileset, sprites, objects, lights, …)
 * cells.json   2D tile grid
 * heights.json 2D height grid (optional)
 * as well as the legacy single-blob form ({cells, ...meta}).
 */

/**
 * @typedef {Object} MapDocument
 * @property {Object} meta
 * @property {Array<Array<*>>} cells
 * @property {Array<Array<number>>} heights
 * @property {Array} attributes
 * @param {number} [width] - Width.
 * @param {number} [height] - Height.
 * @returns {{ meta: Record<string, any>, cells: any, heights: any, attributes: Array<any> }}
 */

export function emptyMap(width = 16, height = 16) {
  return {
    meta: { width, height, tileset: null, sprites: [], objects: [], lights: [], animatedTiles: [] },
    cells: Array.from({ length: height }, () => Array(width).fill(0)),
    heights: Array.from({ length: height }, () => Array(width).fill(0)),
    attributes: [],
  };
}

/**
 * Create an initialized empty grid for a new map in the Map Editor.
 * @param {number} width
 * @param {number} height
 * @param {string} [defaultTile='FLOOR']
 */
export function createEmptyMapGrid(width, height, defaultTile = 'FLOOR') {
  const w = Math.max(1, width || 10);
  const h = Math.max(1, height || 10);
  return {
    width: w,
    height: h,
    cells: Array.from({ length: h }, () => Array(w).fill(defaultTile)),
    heights: Array.from({ length: h }, () => Array(w).fill(0)),
    attributes: Array.from({ length: h }, () => Array.from({ length: w }, () => ({}))),
  };
}

/**
 * Parse the `content` prop shapes accepted by UnifiedMapEditor into a
 * normalized MapDocument.  Never throws for malformed input — issues
 * are reported via validate().
 * @param {string|Object|Array} content
 * @returns {MapDocument}
 */
export function parseMapDocument(content) {
  const doc = emptyMap();
  if (content == null) return doc;

  let data = content;
  if (typeof content === 'string') {
    try {
      data = JSON.parse(content);
    } catch {
      doc.meta.parseError = 'invalid JSON';
      return doc;
    }
  }

  if (Array.isArray(data)) {
    doc.cells = data;
  } else if (data && typeof data === 'object') {
    if (Array.isArray(data.cells)) doc.cells = data.cells;
    if (Array.isArray(data.heights)) doc.heights = data.heights;
    if (Array.isArray(data.attributes)) doc.attributes = data.attributes;
    const meta = { ...data };
    delete meta.cells;
    delete meta.heights;
    delete meta.attributes;
    doc.meta = { ...doc.meta, ...meta };
  }

  return normalizeMapDocument(doc);
}

/**
 * Attach the sidecar files (cells.json / heights.json) produced by
 * the app-level save path.
 * @param {Object} doc - Doc.
 * @param {{ cellsJson: any, heightsJson: any }} [options] - Options object.
 */
export function attachSidecars(doc, { cellsJson, heightsJson } = {}) {
  if (typeof cellsJson === 'string') {
    try {
      const cells = JSON.parse(cellsJson);
      if (Array.isArray(cells)) doc.cells = cells;
    } catch {
      doc.meta.cellsParseError = 'invalid cells.json';
    }
  }
  if (typeof heightsJson === 'string') {
    try {
      const heights = JSON.parse(heightsJson);
      if (Array.isArray(heights)) doc.heights = heights;
    } catch {
      doc.meta.heightsParseError = 'invalid heights.json';
    }
  }
  return normalizeMapDocument(doc);
}

/**
 * Ensure rectangular grids and coherent dimensions.
 * @param {Object} doc - Doc.
 */
export function normalizeMapDocument(doc) {
  const height = doc.cells.length;
  const width = height > 0 ? Math.max(...doc.cells.map(r => (Array.isArray(r) ? r.length : 0))) : 0;
  doc.cells = doc.cells.map(row => {
    // Preserve non-array rows so validateMapDocument can flag malformed-row
    if (!Array.isArray(row)) return row;
    const r = row.slice();
    while (r.length < width) r.push(0);
    return r.slice(0, width);
  });
  if (doc.heights.length !== height) {
    doc.heights = Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_, x) => doc.heights[y]?.[x] ?? 0)
    );
  }
  doc.meta.width = width;
  doc.meta.height = height;
  if (!Array.isArray(doc.meta.sprites)) doc.meta.sprites = [];
  if (!Array.isArray(doc.meta.objects)) doc.meta.objects = [];
  if (!Array.isArray(doc.meta.lights)) doc.meta.lights = [];
  if (!Array.isArray(doc.meta.animatedTiles)) doc.meta.animatedTiles = [];
  if (doc.meta.decals !== undefined && !Array.isArray(doc.meta.decals)) doc.meta.decals = [];
  return doc;
}

/**
 * Typed semantic checks.  Malformed cells produce typed issues
 * instead of exceptions.
 * @returns {Array<{severity:string, code:string, message:string, at?:string}>}
 * @param {Object} doc - Doc.
 */
export function validateMapDocument(doc) {
  const issues = [];
  if (doc.meta.parseError) {
    issues.push({ severity: 'error', code: 'parse-error', message: doc.meta.parseError });
  }
  const { width, height } = doc.meta;
  doc.cells.forEach((row, y) => {
    if (!Array.isArray(row)) {
      issues.push({
        severity: 'error',
        code: 'malformed-row',
        message: `row ${y} is not an array`,
        at: `cells[${y}]`,
      });
      return;
    }
    if (row.length !== width) {
      issues.push({
        severity: 'warning',
        code: 'ragged-row',
        message: `row ${y} has ${row.length} cells, expected ${width}`,
        at: `cells[${y}]`,
      });
    }
    row.forEach((cell, x) => {
      if (
        cell !== null &&
        typeof cell !== 'number' &&
        typeof cell !== 'string' &&
        typeof cell !== 'object'
      ) {
        issues.push({
          severity: 'error',
          code: 'malformed-cell',
          message: `cell (${x},${y}) has unsupported type`,
          at: `cells[${y}][${x}]`,
        });
      }
    });
  });
  if (
    doc.heights.length &&
    (doc.heights.length !== height || doc.heights.some(r => r.length !== width))
  ) {
    issues.push({
      severity: 'warning',
      code: 'heights-mismatch',
      message: 'heights grid dimensions differ from cells',
    });
  }
  return issues;
}

/**
 * Split into the three-file save layout used by the app shell.
 * @param {Object} doc - Doc.
 * @returns {{ map.json: string, cells.json: string, heights.json: string, attributes: any }}
 */
export function serializeMapDocument(doc) {
  const { cells, heights, attributes, meta } = normalizeMapDocument({
    ...doc,
    meta: { ...doc.meta },
  });
  const metaOut = { ...meta };
  delete metaOut.parseError;
  delete metaOut.cellsParseError;
  delete metaOut.heightsParseError;
  return {
    'map.json': `${JSON.stringify(metaOut, null, 2)}\n`,
    'cells.json': `${JSON.stringify(cells)}\n`,
    'heights.json': `${JSON.stringify(heights)}\n`,
    attributes,
  };
}

/** DocumentRegistry adapter descriptor for kind 'map'. */
export const mapDocumentAdapter = {
  kind: 'map',
  load: raw => parseMapDocument(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)),
  migrate: doc => normalizeMapDocument(doc),
  validate: validateMapDocument,
  serialize: doc => serializeMapDocument(doc)['map.json'],
};
/*
 * ------------------------------------------------------------------
 * Editor support helpers (extracted from UnifiedMapEditor / app.jsx)
 * ------------------------------------------------------------------
 * The editor had these rules inline — each one was a known bug source:
 *  - map.json got written with `cells`/`heights` still attached, so the
 *    three-file layout silently collapsed back into one blob on every save;
 *  - the texture atlas was located with `endsWith()` over every file in the
 *    package, so `tiles/floor.png` could win over `tilesets/overworld.png`;
 *  - UV math was repeated inside the render loop and drifted from the
 *    tileset editor's coordinate model.
 * Pure functions here keep those rules single-sourced and testable.
 */

/**
 * Build the object handed to `onSave` for a map. The shell splits this into
 * map.json / cells.json / heights.json, so `cells` and `heights` MUST be
 * top-level keys and MUST NOT be nested inside the metadata.
 *
 * @param {Object} meta       Map metadata (bounds, tileset, sprites, …)
 * @param {Object} state      { cells, heights, attributes, sprites, objects, lights, animatedTiles, triggers }
 * @returns {Record<string, any>}
 */
export function buildMapSaveDocument(meta, state = {}) {
  const {
    cells = [],
    heights = [],
    attributes = [],
    sprites = [],
    objects = [],
    lights = [],
    animatedTiles = [],
    decals,
    triggers = {},
  } = state;

  // Keep synthesized map.portals[] editor proxies out of sprites[] so saving never
  // injects nonexistent `type: "portal"` sprite references into map.json.
  const realSprites = [];
  const portalProxies = [];
  for (const sp of Array.isArray(sprites) ? sprites : []) {
    if (!sp) continue;
    if (sp._fromMapPortals) {
      portalProxies.push(sp);
    } else {
      const cleaned = { ...sp };
      delete cleaned._fromMapPortals;
      delete cleaned._originalPortal;
      realSprites.push(cleaned);
    }
  }

  const doc = {
    ...(meta && typeof meta === 'object' ? meta : {}),
    cells,
    heights,
    attributes,
    sprites: realSprites,
    objects,
    lights,
    animatedTiles,
    ...(Array.isArray(decals) ? { decals } : {}),
  };

  // If the map originally declared top-level portals[], sync any editor edits/deletions
  // made to the synthesized portal proxies back into doc.portals.
  if (Array.isArray(meta?.portals)) {
    if (portalProxies.length > 0) {
      doc.portals = portalProxies.map(proxy => {
        const orig =
          proxy._originalPortal && typeof proxy._originalPortal === 'object'
            ? proxy._originalPortal
            : {};
        const firstZone = Array.isArray(proxy.zones) ? proxy.zones[0] : null;
        const targetMap =
          proxy.targetMap ||
          (typeof firstZone === 'string' ? firstZone : firstZone?.target) ||
          orig.targetMap ||
          orig.targetZone;
        const out = {
          ...orig,
          id: proxy.id || orig.id,
          pos: Array.isArray(proxy.pos) ? proxy.pos : orig.pos,
        };
        if (targetMap) out.targetMap = targetMap;
        if (proxy.targetPortal !== undefined) out.targetPortal = proxy.targetPortal;
        if (proxy.transition !== undefined) out.transition = proxy.transition;
        if (proxy.targetUri !== undefined) out.targetUri = proxy.targetUri;
        if (proxy.label !== undefined) out.label = proxy.label;
        return out;
      });
    } else if (Array.isArray(sprites) && sprites.length > 0) {
      // Preserve meta.portals when sprites were passed without running mergeMapPortalsIntoSprites
      // (e.g. direct programmatic callers or unit tests); clear only if proxies were explicitly removed.
      doc.portals = meta.portals;
    }
  }

  const selectTrigger = triggers.selectTrigger || undefined;
  const scripts = Array.isArray(triggers.scripts) ? triggers.scripts : [];
  doc.selectTrigger = selectTrigger;
  doc.scripts = scripts.length > 0 ? scripts : undefined;

  // Remove undefined / transient keys so the written JSON is clean.
  for (const key of [
    'selectTrigger',
    'scripts',
    'parseError',
    'cellsParseError',
    'heightsParseError',
  ]) {
    if (doc[key] === undefined) delete doc[key];
  }
  if (!Array.isArray(doc.attributes) || doc.attributes.length === 0) delete doc.attributes;
  if (!Array.isArray(doc.heights) || doc.heights.length === 0) delete doc.heights;
  if (Array.isArray(doc.decals) && doc.decals.length === 0) delete doc.decals;
  return doc;
}

export const DECAL_SHAPES = ['circle', 'ring', 'scorch', 'rune', 'puddle', 'crack'];

/**
 * Normalize a projected ground decal entry so the Map Editor and engine
 * share a consistent schema (see specs/formats/map.schema.json).
 * @param {Object} decal - Raw decal object.
 * @param {number} [idx] - Index fallback for ID.
 * @returns {Record<string, any>}
 */
export function normalizeDecal(decal, idx = 0) {
  const src = decal && typeof decal === 'object' ? decal : {};
  const pos = Array.isArray(src.pos) ? src.pos : [0, 0, 0];
  const rawColor = Array.isArray(src.color) ? src.color : [1, 1, 1];
  const is255 = rawColor.some(c => typeof c === 'number' && c > 1);
  const color = is255
    ? [rawColor[0] / 255, rawColor[1] / 255, rawColor[2] / 255]
    : [rawColor[0] ?? 1, rawColor[1] ?? 1, rawColor[2] ?? 1];
  const shape = DECAL_SHAPES.includes(src.shape) ? src.shape : 'circle';
  return {
    ...src,
    id: src.id || `decal_${idx + 1}`,
    shape,
    pos: [Number(pos[0]) || 0, Number(pos[1]) || 0, Number(pos[2]) || 0],
    size: typeof src.size === 'number' && src.size > 0 ? src.size : 1.0,
    rotation: typeof src.rotation === 'number' ? src.rotation : 0,
    color,
    opacity: typeof src.opacity === 'number' ? Math.max(0, Math.min(1, src.opacity)) : 0.85,
    wetness: typeof src.wetness === 'number' ? Math.max(0, Math.min(1, src.wetness)) : 0,
    unlit: Boolean(src.unlit),
    ttl: typeof src.ttl === 'number' ? src.ttl : 0,
  };
}

/**
 * Normalize a light loaded from map JSON so the editor always has the
 * fields it edits. Matches the engine light model (see scene/zone.js):
 * id, pos, color [r,g,b] 0-255, density (intensity), enabled.
 * Unknown extra fields are preserved.
 * @param {PointLight} light - Light.
 * @param {number} [idx] - Idx.
 * @returns {Record<string, any>}
 */
export function normalizeLight(light, idx = 0) {
  const source = light && typeof light === 'object' ? light : {};
  const pos = Array.isArray(source.pos)
    ? source.pos
    : Array.isArray(source.position)
      ? source.position
      : [];
  const rawColor = Array.isArray(source.color) ? source.color : [];
  // Engine maps may store RGB as normalized 0..1 floats or 0..255 ints.
  const isNormalized =
    rawColor.length >= 3 &&
    rawColor.every(c => typeof c === 'number' && c >= 0 && c <= 1) &&
    rawColor.some(c => c > 0);
  const color = isNormalized
    ? [Math.round(rawColor[0] * 255), Math.round(rawColor[1] * 255), Math.round(rawColor[2] * 255)]
    : [rawColor[0] ?? 255, rawColor[1] ?? 255, rawColor[2] ?? 255];
  const density =
    typeof source.density === 'number'
      ? source.density
      : typeof source.intensity === 'number'
        ? source.intensity
        : 1;
  const intensity = typeof source.intensity === 'number' ? source.intensity : density;
  return {
    enabled: true,
    ...source,
    id: source.id || `light-${idx + 1}`,
    pos: [pos[0] ?? 0, pos[1] ?? 0, pos[2] ?? 0],
    color,
    density,
    intensity,
  };
}

/**
 * `[r,g,b]` (0-255 or 0-1) -> `#rrggbb` for `<input type="color">`.
 * @param {*} rgb - RGB.
 * @returns {string}
 */
export function rgbToHex(rgb) {
  const arr = Array.isArray(rgb) ? rgb : [];
  const isNorm =
    arr.length >= 3 &&
    arr.every(c => typeof c === 'number' && c >= 0 && c <= 1) &&
    arr.some(c => c > 0);
  const clamp = v => Math.max(0, Math.min(255, Math.round((Number(v) || 0) * (isNorm ? 255 : 1))));
  const [r = 255, g = 255, b = 255] = arr;
  return '#' + [clamp(r), clamp(g), clamp(b)].map(v => v.toString(16).padStart(2, '0')).join('');
}

/**
 * `#rrggbb` -> `[r,g,b]` (0-255).
 * @param {*} hex - Hex.
 * @returns {number[]}
 */
export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Resolve an asset reference (e.g. a tileset `src`) against a list of
 * package-relative paths.
 *
 * Resolution order — each step is MORE permissive than the last, so an exact
 * path always wins over a basename match (the old `endsWith()` bug):
 *   1. exact, leading-slash-normalized path
 *   2. path with a known directory prefix removed (`assets/`, `package/`)
 *   3. same-directory sibling of `fromPath` (relative reference)
 *   4. unique basename match anywhere in the package
 *
 * @param {string} ref            Reference as written in the document
 * @param {string[]} paths        All package file paths (posix, no leading `/`)
 * @param {Object} [opts]
 * @param {string} [opts.fromPath] Path of the referring document (relative refs)
 * @returns {string|null}         The resolved path, or null
 */
export function resolveAssetPath(ref, paths = [], { fromPath = '' } = {}) {
  if (!ref || typeof ref !== 'string') return null;
  const clean = ref.trim().replace(/^\.?\//, '');
  const list = paths.map(p => String(p || '').replace(/^\.?\//, '')).filter(Boolean);

  if (list.includes(clean)) return clean;

  for (const prefix of ['assets/', 'package/']) {
    if (clean.startsWith(prefix)) {
      const stripped = clean.slice(prefix.length);
      if (list.includes(stripped)) return stripped;
    }
  }

  if (fromPath) {
    const dir = fromPath.includes('/') ? fromPath.slice(0, fromPath.lastIndexOf('/') + 1) : '';
    const sibling = normalizePackagePath(dir + clean);
    if (list.includes(sibling)) return sibling;
  }

  const base = clean.split('/').pop();
  if (base) {
    const matches = list.filter(p => p.split('/').pop() === base);
    if (matches.length === 1) return matches[0];
  }
  return null;
}

/**
 * Collapse `.` / `..` / duplicate slashes in a package-relative path.
 * @param {string} path - Path.
 * @returns {string}
 */
export function normalizePackagePath(path) {
  const out = [];
  for (const part of String(path || '').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (out.length) out.pop();
    } else {
      out.push(part);
    }
  }
  return out.join('/');
}

/**
 * Compute UV rectangle for a texture cell in a tileset atlas.
 *
 * The tileset model (PixoSpritz): `textures[name] = [column, row]`,
 * `tileSize` is the cell size; `sheetSize` is `[w, h]` in pixels and may be
 * omitted — in that case the atlas image's natural size is used.
 *
 * @param {Record<string, any>} tileset   Tileset document
 * @param {string} name      Texture name (key of `textures`)
 * @param {Object} [opts]
 * @param {[number, number]} [opts.imageSize] Natural atlas size fallback
 * @returns {{u0:number,v0:number,u1:number,v1:number}|null}
 */
export function textureCellUV(tileset, name, { imageSize, inset = false } = {}) {
  const pos = tileset?.textures?.[name];
  if (!Array.isArray(pos)) return null;
  const tileSize = Number(tileset?.tileSize) || 16;
  const sheet = Array.isArray(tileset?.sheetSize) ? tileset.sheetSize : [];
  const sheetW = Number(sheet[0]) || Number(imageSize?.[0]) || tileSize;
  const sheetH = Number(sheet[1]) || Number(imageSize?.[1]) || tileSize;
  const col = Number(pos[0]) || 0;
  const row = Number(pos[1]) || 0;
  const padU = inset ? 0.25 / sheetW : 0;
  const padV = inset ? 0.25 / sheetH : 0;
  return {
    u0: (col * tileSize) / sheetW + padU,
    v0: (row * tileSize) / sheetH + padV,
    u1: ((col + 1) * tileSize) / sheetW - padU,
    v1: ((row + 1) * tileSize) / sheetH - padV,
  };
}

/**
 * Split the flat `[geom, tex, z, …]` tile triplet array into layer objects.
 * @param {*} tileArray - Tile array.
 * @returns {Array<any>}
 */
export function tileLayers(tileArray) {
  const layers = [];
  if (!Array.isArray(tileArray)) return layers;
  for (let i = 0; i < tileArray.length; i += 3) {
    layers.push({
      geometry: tileArray[i],
      texture: tileArray[i + 1],
      zOffset: tileArray[i + 2] ?? 0,
    });
  }
  return layers;
}

/**
 * Inverse of tileLayers — back to the flat triplet array.
 * @param {Array} [layers] - Layers.
 * @returns {Array<any>}
 */
export function layersToTileArray(layers = []) {
  const out = [];
  for (const layer of layers) {
    out.push(layer.geometry, layer.texture, layer.zOffset ?? 0);
  }
  return out;
}

/**
 * True when a cell coordinate lies inside a row-major cells grid.
 * @param {*} cells - Cells.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @returns {boolean}
 */
export function inBounds(cells, x, y) {
  return (
    Array.isArray(cells) &&
    y >= 0 &&
    y < cells.length &&
    Array.isArray(cells[y]) &&
    x >= 0 &&
    x < cells[y].length
  );
}

/**
 * Extract the tile key and optional inline elevation from either a string cell
 * ("FLOOR") or a tuple cell ([height, tileKey, geoFlags]).
 * @param {*} cell - Cell.
 * @returns {{ tileType: any, inlineHeight: null }|{ tileType: any, inlineHeight: number }|{ tileType: null, inlineHeight: null }}
 */
export function extractCellTile(cell) {
  if (typeof cell === 'string') {
    return { tileType: cell, inlineHeight: null };
  }
  if (Array.isArray(cell)) {
    if (typeof cell[1] === 'string') {
      const h = typeof cell[0] === 'number' && !Number.isNaN(cell[0]) ? cell[0] : null;
      return { tileType: cell[1], inlineHeight: h };
    }
    if (typeof cell[0] === 'string') {
      const h = typeof cell[2] === 'number' && !Number.isNaN(cell[2]) ? cell[2] : null;
      return { tileType: cell[0], inlineHeight: h };
    }
  }
  return { tileType: null, inlineHeight: null };
}

/**
 * Merges legacy/template top-level `map.portals[]` entries into `map.sprites[]`
 * so template portals appear and edit in the Map Editor.
 * @param {*} parsedMap - Parsed map.
 * @returns {Array<any>}
 */
export function mergeMapPortalsIntoSprites(parsedMap) {
  const baseSprites = Array.isArray(parsedMap?.sprites) ? parsedMap.sprites : [];
  const rawPortals = Array.isArray(parsedMap?.portals) ? parsedMap.portals : [];
  if (rawPortals.length === 0) return baseSprites;
  const seenIds = new Set(baseSprites.map(s => s?.id).filter(Boolean));
  const synthesized = rawPortals
    .filter(p => p && !seenIds.has(p.id))
    .map(p => {
      const target = p.targetMap || p.targetZone || 'main';
      return {
        id: p.id || `portal_${target}`,
        type: p.type || 'portal',
        pos: Array.isArray(p.pos) ? p.pos : [Number(p.x) || 0, Number(p.y) || 0, Number(p.z) || 0],
        zones: Array.isArray(p.zones)
          ? p.zones
          : [
              {
                target,
                spawn: [Number(p.targetX) || 0, Number(p.targetY) || 0],
              },
            ],
        ...(p.targetMap ? { targetMap: p.targetMap } : {}),
        ...(p.targetPortal ? { targetPortal: p.targetPortal } : {}),
        ...(p.transition ? { transition: p.transition } : {}),
        ...(p.targetUri ? { targetUri: p.targetUri } : {}),
        ...(p.label ? { label: p.label } : {}),
        _fromMapPortals: true,
        _originalPortal: p,
      };
    });
  return [...baseSprites, ...synthesized];
}

/**
 * Parses raw `content` passed to UnifiedMapEditor into normalized editor state slices.
 * @param {string|Object|Array} content - Raw map JSON string, map object, or 2D cell array.
 */
export function parseIncomingMapContent(content) {
  let parsedMap;
  let parsedCells;
  if (typeof content === 'string') {
    let data = null;
    try {
      data = JSON.parse(content);
    } catch {
      data = null;
    }
    if (data?.cells) {
      parsedCells = data.cells;
      parsedMap = data;
    } else if (Array.isArray(data)) {
      parsedCells = data;
      parsedMap = { bounds: [0, 0, data[0]?.length || 0, data.length || 0] };
    } else {
      parsedCells = [];
      parsedMap = { bounds: [0, 0, 0, 0] };
    }
  } else if (content?.cells) {
    parsedCells = content.cells;
    parsedMap = content;
  } else if (Array.isArray(content)) {
    parsedCells = content;
    parsedMap = { bounds: [0, 0, content[0]?.length || 0, content.length || 0] };
  } else {
    parsedCells = [];
    parsedMap = { bounds: [0, 0, 0, 0] };
  }

  let rawHeights;
  let rawAttributes;
  if (parsedMap) {
    rawHeights = parsedMap.heights;
    rawAttributes = parsedMap.attributes;
    const metaOnly = { ...parsedMap };
    for (const k of ['cells', 'heights', 'attributes']) delete metaOnly[k];
    parsedMap = metaOnly;
  }

  const cells = parsedCells || [];
  const sprites = mergeMapPortalsIntoSprites(parsedMap);
  const objects = Array.isArray(parsedMap?.objects) ? parsedMap.objects : [];
  const triggers = {
    selectTrigger: parsedMap?.selectTrigger || '',
    scripts: parsedMap?.scripts || [],
  };
  const lights = (parsedMap?.lights && Array.isArray(parsedMap.lights) ? parsedMap.lights : []).map(
    (light, idx) => normalizeLight(light, idx)
  );
  const animatedTiles = Array.isArray(parsedMap?.animatedTiles) ? parsedMap.animatedTiles : [];
  const heights = rawHeights
    ? rawHeights
    : cells.length > 0
      ? cells.map(row => row.map(() => 0))
      : [];
  const attributes = rawAttributes
    ? rawAttributes
    : cells.length > 0
      ? cells.map(row => row.map(() => ({})))
      : [];

  return {
    parsedMap,
    parsedCells,
    cells,
    heights,
    attributes,
    sprites,
    objects,
    triggers,
    lights,
    animatedTiles,
  };
}
