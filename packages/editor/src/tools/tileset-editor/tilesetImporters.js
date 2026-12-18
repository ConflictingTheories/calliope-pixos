/*
 * ---------------------------------------------------------------
 *   PixoSpritz – Editor – Third-Party Tileset Importers & Slicers
 * ---------------------------------------------------------------
 * Pure parsers for importing external tileset/atlas formats into
 * PixoSpritz tileset.json structure:
 *   • Tiled JSON (.tsj / .json)
 *   • Tiled XML (.tsx)
 *   • Aseprite JSON Sprite/Tile Sheet (.json)
 *   • TexturePacker JSON Hash & Array (.json)
 *   • Full-Sheet Grid Auto-Slicer
 */

/**
 * Sanitizes texture key.
 * @param {string} raw - Raw.
 * @param {string} [fallback] - Fallback.
 * @returns {string}
 */
function sanitizeTextureKey(raw, fallback = 'TILE') {
  const clean = String(raw || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
  return clean || fallback;
}

/**
 * Executes unique key.
 * @param {string} base - Base.
 * @param {Object} map - Map.
 * @returns {string}
 */
function uniqueKey(base, map) {
  let key = sanitizeTextureKey(base);
  if (!(key in map)) return key;
  let i = 2;
  while (`${key}_${i}` in map) i++;
  return `${key}_${i}`;
}

/**
 * Slice an entire tileset grid into named texture coordinates.
 * @param {{ sheetWidth: number, sheetHeight: number, tileSize: number, margin?: number, [key: string]: any }} options - Options object.
 * @returns {{ textures: Record<string, any>, added: number, cols: number, rows: number }}
 */
export function autoSliceFullSheet({
  sheetWidth,
  sheetHeight,
  tileSize,
  margin = 0,
  spacing = 0,
  prefix = 'TILE',
  existingTextures = {},
  skipOccupied = true,
}) {
  const ts = Math.max(1, Math.trunc(Number(tileSize) || 16));
  const sw = Math.max(ts, Math.trunc(Number(sheetWidth) || ts));
  const sh = Math.max(ts, Math.trunc(Number(sheetHeight) || ts));
  const m = Math.max(0, Math.trunc(Number(margin) || 0));
  const sp = Math.max(0, Math.trunc(Number(spacing) || 0));
  const step = ts + sp;

  const cols = Math.max(1, Math.floor((sw - m * 2 + sp) / step));
  const rows = Math.max(1, Math.floor((sh - m * 2 + sp) / step));

  const next = { ...existingTextures };
  const occupied = new Set(
    Object.values(next)
      .filter(p => Array.isArray(p) && p.length >= 2)
      .map(p => `${p[0]},${p[1]}`)
  );

  let added = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (skipOccupied && occupied.has(`${c},${r}`)) continue;
      const key = uniqueKey(`${prefix}_${r}_${c}`, next);
      next[key] = [c, r];
      occupied.add(`${c},${r}`);
      added++;
    }
  }
  return { textures: next, added, cols, rows };
}

/**
 * Parse Tiled JSON tileset (.tsj / .json) into PixoSpritz tileset fields.
 * @param {string} jsonText - JSON text.
 * @returns {Record<string, any>}
 */
export function parseTiledJson(jsonText) {
  const doc = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
  if (!doc || typeof doc !== 'object' || (!doc.tilewidth && !doc.tilecount && !doc.columns)) {
    throw new Error('Not a valid Tiled JSON (.tsj) tileset.');
  }

  const tileSize = Math.max(1, Math.trunc(Number(doc.tilewidth || doc.tileheight) || 16));
  const sheetW = Math.max(
    tileSize,
    Math.trunc(Number(doc.imagewidth) || tileSize * (doc.columns || 1))
  );
  const sheetH = Math.max(
    tileSize,
    Math.trunc(
      Number(doc.imageheight) ||
        tileSize * Math.max(1, Math.ceil((doc.tilecount || 1) / Math.max(1, doc.columns || 1)))
    )
  );
  const cols = Math.max(1, Math.trunc(Number(doc.columns) || Math.floor(sheetW / tileSize)));
  const count = Math.max(
    1,
    Math.trunc(Number(doc.tilecount) || cols * Math.floor(sheetH / tileSize))
  );

  const textures = {};
  const tileMetadata = {};
  const animations = {};

  const tileById = new Map();
  if (Array.isArray(doc.tiles)) {
    for (const t of doc.tiles) {
      if (t && Number.isInteger(t.id)) tileById.set(t.id, t);
    }
  }

  const idToKey = new Map();
  for (let id = 0; id < count; id++) {
    const col = id % cols;
    const row = Math.floor(id / cols);
    const meta = tileById.get(id);
    const baseName = meta?.type || meta?.class || meta?.name || `TILE_${id}`;
    const key = uniqueKey(baseName, textures);
    textures[key] = [col, row];
    idToKey.set(id, key);

    if (Array.isArray(meta?.properties) && meta.properties.length > 0) {
      const flags = {};
      for (const prop of meta.properties) {
        if (!prop?.name) continue;
        const lower = String(prop.name).toLowerCase();
        if (['solid', 'water', 'hazard', 'stairs', 'noentry'].includes(lower)) {
          flags[lower === 'noentry' ? 'noEntry' : lower] = Boolean(prop.value);
        }
      }
      if (Object.keys(flags).length > 0) {
        tileMetadata[key] = { flags };
      }
    }
  }

  // Wire Tiled tile animations
  for (const [id, meta] of tileById.entries()) {
    if (Array.isArray(meta?.animation) && meta.animation.length > 0) {
      const key = idToKey.get(id);
      if (!key) continue;
      const frames = meta.animation.map(f => idToKey.get(f.tileid)).filter(Boolean);
      const avgMs =
        meta.animation.reduce((sum, f) => sum + (Number(f.duration) || 250), 0) /
        meta.animation.length;
      const fps = Math.max(1, Math.min(60, Math.round(1000 / Math.max(16, avgMs))));
      if (frames.length > 0) {
        animations[key] = { frames, fps, scroll: [0, 0] };
      }
    }
  }

  return {
    format: 'tiled-json',
    name: doc.name || undefined,
    src: doc.image ? String(doc.image).replace(/^(\.\.\/)+/, '') : undefined,
    tileSize,
    sheetSize: [sheetW, sheetH],
    textures,
    ...(Object.keys(tileMetadata).length > 0 ? { tileMetadata } : {}),
    ...(Object.keys(animations).length > 0 ? { animations } : {}),
  };
}

/**
 * Parse Tiled XML tileset (.tsx) using lightweight regex/attribute extraction
 * so it works identically in browser and Node/Vitest environments.
 * @param {string} xmlText - Xml text.
 * @returns {{ format: string }}
 */
export function parseTiledXml(xmlText) {
  const raw = String(xmlText || '');
  const tilesetTag = raw.match(/<tileset\b([^>]*)>/i);
  if (!tilesetTag) {
    throw new Error('Not a valid Tiled XML (.tsx) tileset.');
  }

  const getAttr = (attrs, name) => {
    const m = attrs.match(new RegExp(`\\b${name}="([^"]*)"`, 'i'));
    return m ? m[1] : null;
  };

  const tsAttrs = tilesetTag[1];
  const name = getAttr(tsAttrs, 'name') || undefined;
  const tileSize = Math.max(1, Math.trunc(Number(getAttr(tsAttrs, 'tilewidth')) || 16));
  const tilecount = Number(getAttr(tsAttrs, 'tilecount')) || 0;
  const columns = Number(getAttr(tsAttrs, 'columns')) || 0;

  const imageTag = raw.match(/<image\b([^>]*)\/?>/i);
  const imgAttrs = imageTag ? imageTag[1] : '';
  const imageSrc = getAttr(imgAttrs, 'source');
  const imagewidth = Number(getAttr(imgAttrs, 'width')) || tileSize * Math.max(1, columns);
  const imageheight =
    Number(getAttr(imgAttrs, 'height')) ||
    tileSize * Math.max(1, Math.ceil((tilecount || 1) / Math.max(1, columns)));

  const tiles = [];
  const tileRegex = /<tile\b([^>]*?)(?:\/>|>([\s\S]*?)<\/tile>)/gi;
  let match;
  while ((match = tileRegex.exec(raw)) !== null) {
    const attrs = match[1];
    const body = match[2] || '';
    const id = Number(getAttr(attrs, 'id'));
    if (!Number.isInteger(id)) continue;
    const type = getAttr(attrs, 'type') || getAttr(attrs, 'class') || undefined;
    const properties = [];
    const propRegex = /<property\b([^>]*?)\/?>/gi;
    let pm;
    while ((pm = propRegex.exec(body)) !== null) {
      const pName = getAttr(pm[1], 'name');
      const pVal = getAttr(pm[1], 'value');
      if (pName) {
        properties.push({
          name: pName,
          value: pVal === 'true' ? true : pVal === 'false' ? false : pVal,
        });
      }
    }
    const animation = [];
    const frameRegex = /<frame\b([^>]*?)\/?>/gi;
    let fm;
    while ((fm = frameRegex.exec(body)) !== null) {
      const tileid = Number(getAttr(fm[1], 'tileid'));
      const duration = Number(getAttr(fm[1], 'duration')) || 250;
      if (Number.isInteger(tileid)) animation.push({ tileid, duration });
    }
    tiles.push({
      id,
      type,
      ...(properties.length ? { properties } : {}),
      ...(animation.length ? { animation } : {}),
    });
  }

  const parsed = parseTiledJson({
    name,
    tilewidth: tileSize,
    tileheight: tileSize,
    tilecount:
      tilecount ||
      Math.max(1, Math.floor(imagewidth / tileSize) * Math.floor(imageheight / tileSize)),
    columns: columns || Math.max(1, Math.floor(imagewidth / tileSize)),
    image: imageSrc || undefined,
    imagewidth,
    imageheight,
    tiles,
  });

  return { ...parsed, format: 'tiled-tsx' };
}

/**
 * Parse Aseprite or TexturePacker JSON sprite/tileset atlas (.json).
 * Supports both hash (`frames: { name: { frame: {x,y,w,h} } }`) and
 * array (`frames: [ { filename, frame: {x,y,w,h} } ]`) formats.
 * @param {string} jsonText - JSON text.
 * @returns {Record<string, any>}
 */
export function parseAtlasJson(jsonText) {
  const doc = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
  if (!doc || typeof doc !== 'object' || !doc.frames) {
    throw new Error('Not a valid Aseprite or TexturePacker JSON atlas.');
  }

  const entries = Array.isArray(doc.frames)
    ? doc.frames.map((item, idx) => [item.filename || `FRAME_${idx}`, item])
    : Object.entries(doc.frames);

  if (entries.length === 0) {
    throw new Error('Atlas JSON contains no frames.');
  }

  const firstFrame = entries[0][1]?.frame;
  const tileSize = Math.max(1, Math.trunc(Number(firstFrame?.w || firstFrame?.h) || 16));
  const sheetW = Math.max(tileSize, Math.trunc(Number(doc.meta?.size?.w) || tileSize));
  const sheetH = Math.max(tileSize, Math.trunc(Number(doc.meta?.size?.h) || tileSize));

  const textures = {};
  const frameIndexToKey = [];
  for (let i = 0; i < entries.length; i++) {
    const [rawName, item] = entries[i];
    const f = item?.frame;
    if (!f) continue;
    const col = Math.max(0, Math.floor((Number(f.x) || 0) / tileSize));
    const row = Math.max(0, Math.floor((Number(f.y) || 0) / tileSize));
    const key = uniqueKey(rawName, textures);
    textures[key] = [col, row];
    frameIndexToKey[i] = key;
  }

  // Convert Aseprite frameTags into tile animations
  const animations = {};
  if (Array.isArray(doc.meta?.frameTags)) {
    for (const tag of doc.meta.frameTags) {
      const from = Math.max(0, Math.trunc(Number(tag.from) || 0));
      const to = Math.min(entries.length - 1, Math.trunc(Number(tag.to) || from));
      const frames = [];
      let totalMs = 0;
      for (let i = from; i <= to; i++) {
        if (frameIndexToKey[i]) {
          frames.push(frameIndexToKey[i]);
          totalMs += Number(entries[i]?.[1]?.duration) || 150;
        }
      }
      if (frames.length > 0) {
        const avgMs = totalMs / frames.length;
        const fps = Math.max(1, Math.min(60, Math.round(1000 / Math.max(16, avgMs))));
        animations[frames[0]] = { frames, fps, scroll: [0, 0] };
      }
    }
  }

  const isAseprite = Boolean(
    String(doc.meta?.app || '')
      .toLowerCase()
      .includes('aseprite') || Array.isArray(doc.meta?.frameTags)
  );

  return {
    format: isAseprite ? 'aseprite-json' : 'texturepacker-json',
    src: doc.meta?.image ? String(doc.meta.image) : undefined,
    tileSize,
    sheetSize: [sheetW, sheetH],
    textures,
    ...(Object.keys(animations).length > 0 ? { animations } : {}),
  };
}

/**
 * Auto-detect format (Tiled .tsx XML, Tiled .tsj JSON, Aseprite JSON,
 * or TexturePacker JSON) and parse into PixoSpritz tileset fields.
 * @param {string} rawText - Raw text.
 * @returns {*}
 */
export function importThirdPartyTileset(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) throw new Error('Empty tileset import input.');
  if (trimmed.startsWith('<')) {
    return parseTiledXml(trimmed);
  }
  const parsed = JSON.parse(trimmed);
  if (parsed && parsed.frames) {
    return parseAtlasJson(parsed);
  }
  return parseTiledJson(parsed);
}
