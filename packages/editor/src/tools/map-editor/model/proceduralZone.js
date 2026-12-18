/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Procedural Zone Generator
 * ---------------------------------------------------------------
 * Deterministic, seeded procedural zone generator with sane defaults
 * for Dungeon, Terraced Overworld, Cavern/Grotto, Town Courtyard,
 * and Tactics Arena layouts (including multi-level stairs/overpasses,
 * lights, and spawn/exit portals).
 */

export const PROCEDURAL_PRESETS = [
  {
    id: 'dungeon',
    label: 'Dungeon (Rooms & Corridors)',
    description: 'Connected rooms, hallways, perimeter walls, torches, and entrance/exit portals.',
    defaults: { width: 20, height: 20, elevationVariance: 1 },
  },
  {
    id: 'overworld',
    label: 'Terraced Overworld / Island',
    description: 'Smooth multi-tier hills, shoreline border, paths, and scenic clearings.',
    defaults: { width: 20, height: 20, elevationVariance: 3 },
  },
  {
    id: 'cavern',
    label: 'Cavern / Bioluminescent Grotto',
    description: 'Organic cellular-automata cave chambers with glowing crystal lights.',
    defaults: { width: 20, height: 20, elevationVariance: 2 },
  },
  {
    id: 'courtyard',
    label: 'Town Courtyard & Overpass',
    description: 'Central plaza, stone paths, elevated walkway bridge with stairs, and lanterns.',
    defaults: { width: 18, height: 18, elevationVariance: 2 },
  },
  {
    id: 'tactics_arena',
    label: 'Tactics Arena (Multi-Level)',
    description:
      'Symmetric high-ground battlefield with ramps, overpass bridge, and deploy panels.',
    defaults: { width: 16, height: 16, elevationVariance: 3 },
  },
];

/**
 * Executes hash seed.
 * @param {number} seed - Seed.
 * @returns {number}
 */
function hashSeed(seed) {
  const str = String(seed ?? 'pixospritz');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Executes mulberry32.
 * @param {*} seedNum - Seed num.
 * @returns {Function}
 */
function mulberry32(seedNum) {
  let a = seedNum >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Executes pick tile key.
 * @param {*} tileKeys - Tile keys.
 * @param {*} patterns - Patterns.
 * @param {string} fallback - Fallback.
 * @returns {*}
 */
function pickTileKey(tileKeys, patterns, fallback) {
  for (const pat of patterns) {
    const found = tileKeys.find(k => pat.test(k));
    if (found) return found;
  }
  return fallback;
}

/**
 * Resolves palette.
 * @param {Array} [availableTiles] - Available tiles.
 * @returns {Record<string, any>}
 */
function resolvePalette(availableTiles = []) {
  const keys = Array.isArray(availableTiles)
    ? availableTiles
    : availableTiles && typeof availableTiles === 'object'
      ? Object.keys(availableTiles)
      : [];
  const primary = pickTileKey(
    keys,
    [/^floor$/i, /grass/i, /ground/i, /stone/i],
    keys[0] || 'FLOOR'
  );
  const wall = pickTileKey(keys, [/wall/i, /cliff/i, /rock/i, /hedge/i, /block/i], primary);
  const path = pickTileKey(
    keys,
    [/path/i, /road/i, /cobble/i, /brick/i, /tile/i, /wood/i],
    primary
  );
  const water = pickTileKey(keys, [/water/i, /river/i, /pond/i, /void/i], primary);
  const accent = pickTileKey(keys, [/bridge/i, /stair/i, /wood/i, /carpet/i, /plaza/i], path);
  return { floor: primary, wall, path, water, accent };
}

/**
 * Generates a complete procedural zone payload:
 * { cells, heights, attributes, lights, sprites }
 * @param {{ preset?: string, width?: number, height?: number, seed?: string, [key: string]: any }} [options] - Options object.
 * @returns {Record<string, any>}
 */
export function generateProceduralZone({
  preset = 'dungeon',
  width = 18,
  height = 18,
  seed = 'sanctum-42',
  elevationVariance = 2,
  includeProps = true,
  availableTiles = [],
} = {}) {
  const w = Math.max(8, Math.min(64, Math.trunc(Number(width) || 18)));
  const h = Math.max(8, Math.min(64, Math.trunc(Number(height) || 18)));
  const maxElev = Math.max(0, Math.min(8, Math.trunc(Number(elevationVariance) || 0)));
  const rng = mulberry32(hashSeed(`${preset}:${seed}:${w}x${h}`));
  const pal = resolvePalette(availableTiles);

  const cells = Array.from({ length: h }, () => Array(w).fill(pal.floor));
  const heights = Array.from({ length: h }, () => Array(w).fill(0));
  const attributes = Array.from({ length: h }, () =>
    Array.from({ length: w }, () => ({ walkable: true }))
  );
  const lights = [];
  const sprites = [];

  if (preset === 'dungeon') {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        cells[y][x] = pal.wall;
        heights[y][x] = Math.max(1, maxElev);
        attributes[y][x] = { walkable: false };
      }
    }

    const rooms = [];
    const targetRooms = Math.max(3, Math.min(8, Math.floor((w * h) / 48)));
    for (let attempt = 0; attempt < targetRooms * 6 && rooms.length < targetRooms; attempt++) {
      const rw = 3 + Math.floor(rng() * Math.min(5, Math.max(2, Math.floor(w / 3))));
      const rh = 3 + Math.floor(rng() * Math.min(5, Math.max(2, Math.floor(h / 3))));
      const rx = 1 + Math.floor(rng() * Math.max(1, w - rw - 2));
      const ry = 1 + Math.floor(rng() * Math.max(1, h - rh - 2));
      const overlaps = rooms.some(
        r => rx <= r.x + r.w && rx + rw >= r.x && ry <= r.y + r.h && ry + rh >= r.y
      );
      if (overlaps) continue;
      const elev = maxElev > 0 ? Math.floor(rng() * Math.min(2, maxElev + 1)) : 0;
      rooms.push({
        x: rx,
        y: ry,
        w: rw,
        h: rh,
        cx: Math.floor(rx + rw / 2),
        cy: Math.floor(ry + rh / 2),
        elev,
      });
      for (let y = ry; y < ry + rh; y++) {
        for (let x = rx; x < rx + rw; x++) {
          cells[y][x] = pal.floor;
          heights[y][x] = elev;
          attributes[y][x] = { walkable: true };
        }
      }
    }

    if (rooms.length === 0) {
      rooms.push({
        x: 2,
        y: 2,
        w: w - 4,
        h: h - 4,
        cx: Math.floor(w / 2),
        cy: Math.floor(h / 2),
        elev: 0,
      });
      for (let y = 2; y < h - 2; y++) {
        for (let x = 2; x < w - 2; x++) {
          cells[y][x] = pal.floor;
          heights[y][x] = 0;
          attributes[y][x] = { walkable: true };
        }
      }
    }

    // Carve L-shaped corridors between consecutive rooms
    for (let i = 1; i < rooms.length; i++) {
      const prev = rooms[i - 1];
      const curr = rooms[i];
      let cx = prev.cx;
      let cy = prev.cy;
      while (cx !== curr.cx) {
        cells[cy][cx] = pal.path;
        heights[cy][cx] = Math.min(prev.elev, curr.elev);
        attributes[cy][cx] = { walkable: true };
        cx += Math.sign(curr.cx - cx);
      }
      while (cy !== curr.cy) {
        cells[cy][cx] = pal.path;
        heights[cy][cx] = Math.min(prev.elev, curr.elev);
        attributes[cy][cx] = { walkable: true };
        cy += Math.sign(curr.cy - cy);
      }
    }

    if (includeProps) {
      rooms.forEach((r, idx) => {
        lights.push({
          id: `torch_${idx + 1}`,
          pos: [r.cx, r.cy, r.elev + 1.5],
          color: [255, 195, 110],
          density: 1.15,
          enabled: true,
        });
      });
      const first = rooms[0];
      const last = rooms[rooms.length - 1];
      attributes[first.cy][first.cx] = { walkable: true, basePanel: true };
      sprites.push({
        id: 'dungeon_exit',
        type: 'portal',
        pos: [last.cx, last.cy, last.elev],
        facing: 'Down',
        zones: [],
        transition: { effect: 'fade', duration: 450 },
      });
    }
  } else if (preset === 'overworld') {
    const cx = w / 2;
    const cy = h / 2;
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (x - cx) / (w * 0.5);
        const dy = (y - cy) / (h * 0.5);
        const radial = Math.hypot(dx, dy);
        const wave = Math.sin(x * 0.42 + p1) * 0.5 + Math.cos(y * 0.38 + p2) * 0.5;
        if (radial > 0.92) {
          cells[y][x] = pal.water;
          heights[y][x] = 0;
          attributes[y][x] = { walkable: false };
        } else {
          const elev = Math.max(
            0,
            Math.min(maxElev, Math.round((1 - radial) * maxElev + wave * 0.6))
          );
          heights[y][x] = elev;
          cells[y][x] = Math.abs(x - Math.floor(cx)) <= 0 ? pal.path : pal.floor;
          attributes[y][x] = { walkable: true };
        }
      }
    }
    if (includeProps) {
      const mx = Math.floor(cx);
      const my = Math.floor(cy);
      lights.push({
        id: 'sun_beacon',
        pos: [mx, my, (heights[my]?.[mx] ?? 0) + 2],
        color: [255, 240, 195],
        density: 1.25,
        enabled: true,
      });
    }
  } else if (preset === 'cavern') {
    // Cellular automata cavern
    let grid = Array.from({ length: h }, (_, y) =>
      Array.from({ length: w }, (_, x) =>
        x === 0 || y === 0 || x === w - 1 || y === h - 1 ? 1 : rng() < 0.44 ? 1 : 0
      )
    );
    for (let iter = 0; iter < 3; iter++) {
      const next = grid.map(r => r.slice());
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          let walls = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx !== 0 || dy !== 0) walls += grid[y + dy][x + dx];
            }
          }
          next[y][x] = walls >= 5 ? 1 : 0;
        }
      }
      grid = next;
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (grid[y][x]) {
          cells[y][x] = pal.wall;
          heights[y][x] = Math.max(1, maxElev);
          attributes[y][x] = { walkable: false };
        } else {
          cells[y][x] = pal.floor;
          heights[y][x] = maxElev > 1 && rng() < 0.25 ? 1 : 0;
          attributes[y][x] = { walkable: true };
        }
      }
    }
    if (includeProps) {
      for (let i = 0; i < 4; i++) {
        const lx = 2 + Math.floor(rng() * Math.max(1, w - 4));
        const ly = 2 + Math.floor(rng() * Math.max(1, h - 4));
        if (!grid[ly]?.[lx]) {
          lights.push({
            id: `crystal_${i + 1}`,
            pos: [lx, ly, (heights[ly]?.[lx] ?? 0) + 1.4],
            color: [95, 225, 255],
            density: 1.2,
            enabled: true,
          });
        }
      }
    }
  } else if (preset === 'courtyard') {
    const midX = Math.floor(w / 2);
    const midY = Math.floor(h / 2);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const isBorder = x === 0 || y === 0 || x === w - 1 || y === h - 1;
        if (isBorder && x !== midX && y !== midY) {
          cells[y][x] = pal.wall;
          heights[y][x] = Math.max(1, maxElev);
          attributes[y][x] = { walkable: false };
        } else if (x === midX || y === midY) {
          cells[y][x] = pal.path;
          heights[y][x] = 0;
          attributes[y][x] = { walkable: true };
        } else {
          cells[y][x] = pal.floor;
          heights[y][x] = 0;
          attributes[y][x] = { walkable: true };
        }
      }
    }
    // Add an elevated overpass walkway across the northern terrace with stairs on both sides
    const bridgeY = Math.max(2, Math.floor(h / 3));
    const deckZ = Math.max(1, Math.min(2, maxElev || 1));
    for (let x = 3; x < w - 3; x++) {
      if (x === 3 || x === w - 4) {
        attributes[bridgeY][x] = {
          walkable: true,
          elevationType: 'stairs',
          stairsDir: x === 3 ? 'E' : 'W',
          upperZ: deckZ,
        };
        cells[bridgeY][x] = pal.accent;
      } else {
        attributes[bridgeY][x] = {
          walkable: true,
          elevationType: 'overpass',
          upperZ: deckZ,
          upperTile: pal.accent,
          underpassWalkable: true,
        };
      }
    }
    if (includeProps) {
      lights.push(
        {
          id: 'plaza_lantern_nw',
          pos: [midX - 2, midY - 2, 1.5],
          color: [255, 220, 145],
          density: 1.1,
          enabled: true,
        },
        {
          id: 'plaza_lantern_se',
          pos: [midX + 2, midY + 2, 1.5],
          color: [255, 220, 145],
          density: 1.1,
          enabled: true,
        }
      );
    }
  } else if (preset === 'tactics_arena') {
    const midX = Math.floor(w / 2);
    const midY = Math.floor(h / 2);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const distCenter = Math.max(Math.abs(x - midX), Math.abs(y - midY));
        const elev =
          distCenter <= 2 ? Math.min(maxElev, 2) : distCenter <= 4 ? Math.min(maxElev, 1) : 0;
        heights[y][x] = elev;
        cells[y][x] = distCenter <= 2 ? pal.accent : distCenter <= 4 ? pal.path : pal.floor;
        const isPlayerSpawn = y >= h - 3 && Math.abs(x - midX) <= 2;
        attributes[y][x] = {
          walkable: true,
          ...(isPlayerSpawn ? { basePanel: true, geoColor: 'blue' } : {}),
        };
      }
    }
    // Stairs leading up to the central dais
    for (const [sx, sy, dir] of [
      [midX, Math.max(1, midY - 3), 'S'],
      [midX, Math.min(h - 2, midY + 3), 'N'],
      [Math.max(1, midX - 3), midY, 'E'],
      [Math.min(w - 2, midX + 3), midY, 'W'],
    ]) {
      attributes[sy][sx] = {
        ...(attributes[sy][sx] || {}),
        walkable: true,
        elevationType: 'stairs',
        stairsDir: dir,
      };
    }
    if (includeProps) {
      lights.push({
        id: 'arena_center_light',
        pos: [midX, midY, (heights[midY]?.[midX] ?? 0) + 2.2],
        color: [255, 232, 165],
        density: 1.3,
        enabled: true,
      });
    }
  }

  return {
    cells,
    heights,
    attributes,
    lights,
    sprites,
    meta: { width: w, height: h, bounds: [0, 0, w, h] },
  };
}

/**
 * Applies a generated procedural zone into UnifiedMapEditor state with undo history.
 * @param {{ includeProps?: any, preset?: any }} opts - Opts.
 * @param {CanvasRenderingContext2D} ctx - Ctx.
 * @returns {*}
 */
export function applyProceduralZoneToEditor(opts, ctx) {
  const gen = generateProceduralZone({
    ...opts,
    availableTiles: ctx.tiles ? Object.keys(ctx.tiles) : [],
  });
  ctx.setCells(gen.cells);
  ctx.setHeights(gen.heights);
  ctx.setAttributes(gen.attributes);
  ctx.setNewMapWidth(gen.meta.width);
  ctx.setNewMapHeight(gen.meta.height);
  ctx.setMap(prev => ({
    ...(prev || {}),
    bounds: gen.meta.bounds,
    width: gen.meta.width,
    height: gen.meta.height,
  }));
  const nextLights = opts.includeProps ? gen.lights : ctx.lights;
  const nextSprites = opts.includeProps
    ? [...ctx.sprites.filter(s => s.id !== 'dungeon_exit'), ...gen.sprites]
    : ctx.sprites;
  if (opts.includeProps) {
    ctx.setLights(nextLights);
    ctx.setSprites(nextSprites);
  }
  ctx.pushHistory(gen.cells, gen.heights, gen.attributes, {
    lights: nextLights,
    sprites: nextSprites,
  });
  ctx.toast.success(
    `Generated ${opts.preset || 'procedural'} zone (${gen.meta.width}×${gen.meta.height})`
  );
  return gen;
}
