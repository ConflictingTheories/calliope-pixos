/**
 * Standard External Asset Importers for PixoSpritz Studio
 *
 * Lossless converters for popular indie authoring tools:
 * - Tiled JSON maps (.tmj / .json) -> PixoSpritz { map, cells, heights, sprites }
 * - Aseprite JSON sprite sheets    -> PixoSpritz sprite.json definition
 */

/**
 * Imports a Tiled JSON map (.tmj) into PixoSpritz map, cells, heights, and sprites.
 * @param {object|string} rawTiled - Parsed Tiled JSON object or raw JSON string
 * @param {object} [options]
 * @param {string} [options.mapId='imported_map']
 * @param {string} [options.tileset='default']
 * @param {Record<number, string>} [options.gidToTile] - Optional explicit GID -> tile key map
 * @returns {{ map: object, cells: string[][], heights: number[][], sprites: object[], warnings: string[] }}
 */
export function importTiledMap(rawTiled, options = {}) {
  const tiled = typeof rawTiled === 'string' ? JSON.parse(rawTiled) : rawTiled;
  if (!tiled || typeof tiled !== 'object') {
    throw new Error('importTiledMap: expected a Tiled JSON object');
  }

  const width = Math.max(1, Number(tiled.width) || 1);
  const height = Math.max(1, Number(tiled.height) || 1);
  const tileW = Number(tiled.tilewidth) || 16;
  const tileH = Number(tiled.tileheight) || 16;
  const mapId = options.mapId || tiled.name || 'imported_map';
  const tileset = options.tileset || tiled.tilesets?.[0]?.name || 'default';
  const gidToTile = options.gidToTile || {};
  const warnings = [];

  const cells = Array.from({ length: height }, () => Array(width).fill('EMPTY'));
  const heights = Array.from({ length: height }, () => Array(width).fill(0));
  const sprites = [];

  const layers = Array.isArray(tiled.layers) ? tiled.layers : [];
  for (const layer of layers) {
    if (!layer || layer.visible === false) continue;

    if (layer.type === 'tilelayer' && Array.isArray(layer.data)) {
      const layerName = String(layer.name || '').toLowerCase();
      const isHeightLayer = layerName === 'heights' || layerName === 'elevation';
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const rawGid = Number(layer.data[y * width + x]) || 0;
          // Strip Tiled flip flags in upper 3 bits
          const gid = rawGid & 0x1fffffff;
          if (gid === 0) continue;
          if (isHeightLayer) {
            heights[y][x] = gid;
          } else {
            cells[y][x] = gidToTile[gid] || `TILE_${gid}`;
          }
        }
      }
    } else if (layer.type === 'objectgroup' && Array.isArray(layer.objects)) {
      for (const obj of layer.objects) {
        const gx = Math.floor((Number(obj.x) || 0) / tileW);
        const gy = Math.floor((Number(obj.y) || 0) / tileH);
        const props = {};
        if (Array.isArray(obj.properties)) {
          for (const p of obj.properties) {
            if (p?.name) props[p.name] = p.value;
          }
        }
        const isPortal =
          String(obj.type || obj.class || '').toLowerCase() === 'portal' ||
          Boolean(props.targetMap);
        sprites.push({
          id: obj.name || `obj_${obj.id ?? sprites.length + 1}`,
          type: isPortal
            ? 'furniture/portal'
            : String(props.spriteType || obj.type || obj.class || 'characters/npc'),
          pos: [gx, gy, heights[gy]?.[gx] ?? 0],
          facing: props.facing || 'Down',
          ...(isPortal && props.targetMap ? { zones: [String(props.targetMap)] } : {}),
          ...(props.targetPortal ? { targetPortal: String(props.targetPortal) } : {}),
          ...(props.selectTrigger ? { selectTrigger: String(props.selectTrigger) } : {}),
        });
      }
    }
  }

  if (layers.length === 0) {
    warnings.push('Tiled map contains no layers; generated an empty grid.');
  }

  const map = {
    id: mapId,
    name: tiled.name || mapId,
    tileset,
    bounds: [0, 0, width, height],
    sprites,
    objects: [],
    lights: [],
  };

  return { map, cells, heights, sprites, warnings };
}

/**
 * Imports an Aseprite JSON export (hash or array frame format + meta.frameTags)
 * into a PixoSpritz v2 sprite.json definition.
 * @param {object|string} rawAseprite - Parsed Aseprite JSON or raw JSON string
 * @param {object} [options]
 * @param {string} [options.src] - Override image path
 * @returns {{ sprite: object, warnings: string[] }}
 */
export function importAsepriteSprite(rawAseprite, options = {}) {
  const ase = typeof rawAseprite === 'string' ? JSON.parse(rawAseprite) : rawAseprite;
  if (!ase || typeof ase !== 'object' || !ase.frames) {
    throw new Error('importAsepriteSprite: expected an Aseprite JSON export with frames');
  }

  const warnings = [];
  const frameList = Array.isArray(ase.frames)
    ? ase.frames
    : Object.entries(ase.frames).map(([name, val]) => ({ filename: name, ...val }));

  if (frameList.length === 0) {
    throw new Error('importAsepriteSprite: Aseprite export contains 0 frames');
  }

  const firstRect = frameList[0].frame || { w: 32, h: 32 };
  const tileSize = [Number(firstRect.w) || 32, Number(firstRect.h) || 32];
  const sheetSize = [
    Number(ase.meta?.size?.w) || tileSize[0] * frameList.length,
    Number(ase.meta?.size?.h) || tileSize[1],
  ];
  const src = options.src || ase.meta?.image || 'sprite.png';

  const coords = frameList.map(f => [Number(f.frame?.x) || 0, Number(f.frame?.y) || 0]);
  const avgDuration =
    frameList.reduce((acc, f) => acc + (Number(f.duration) || 120), 0) / frameList.length;

  const animations = {};
  const tags = Array.isArray(ase.meta?.frameTags) ? ase.meta.frameTags : [];
  if (tags.length > 0) {
    for (const tag of tags) {
      const name = String(tag.name || 'idle').trim();
      const from = Math.max(0, Number(tag.from) || 0);
      const to = Math.min(frameList.length - 1, tag.to != null ? Number(tag.to) : from);
      const indices = [];
      for (let i = from; i <= to; i++) indices.push(i);
      const tagDur =
        indices.reduce((acc, i) => acc + (Number(frameList[i]?.duration) || avgDuration), 0) /
        Math.max(1, indices.length);
      animations[name] = {
        frames: indices,
        frameTime: Math.round(tagDur),
        loop: tag.repeat !== '1',
      };
    }
  } else {
    animations.idle = {
      frames: coords.map((_, idx) => idx),
      frameTime: Math.round(avgDuration),
      loop: true,
    };
  }

  const sprite = {
    src,
    sheetSize,
    tileSize,
    frames: {
      S: coords,
      N: coords,
      E: coords,
      W: coords,
    },
    animations,
  };

  return { sprite, warnings };
}
