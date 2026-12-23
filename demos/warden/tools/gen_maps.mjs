#!/usr/bin/env node
/**
 * Warden map grid generator.
 *
 * Each map is authored as an ASCII layout below; this script validates the
 * rectangle, then writes `maps/<id>/cells.json` ([y][x] tile IDs) and
 * `maps/<id>/heights.json` ([y][x] elevations). The hand-authored
 * `map.json` in each zone carries the actors, lights, portals and story.
 *
 * Run: node tools/gen_maps.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const LEGEND = {
  '#': { tile: 'CASTLE_WALL', h: 2 }, // building / fortress wall
  p: { tile: 'CASTLE_WALL', h: 1 }, // balcony balustrade / low parapet
  '.': { tile: 'COBBLESTONE', h: 0 },
  ',': { tile: 'GRASS', h: 0 },
  g: { tile: 'COBBLESTONE_MOSS', h: 0 },
  w: { tile: 'COBBLESTONE_WET', h: 0 },
  m: { tile: 'MARBLE_PLAZA', h: 0 },
  r: { tile: 'RUNE_PAD', h: 0 },
  s: { tile: 'SANCTUM_FLOOR', h: 0 },
  l: { tile: 'LANTERN_TILE', h: 0 },
  b: { tile: 'WOOD_BRIDGE', h: 0 },
  '~': { tile: 'WATER', h: -0.25 },
  e: { tile: 'EMPTY', h: -2 },
};

const maps = {};

/* ── Palace Spire · the Governor's balcony ─────────────────────────────────
 * A marble terrace with reflecting pools, a central dais and a balustrade
 * over the drop to the city. The Palace facade closes the north edge.
 */
maps.palace_spire = {
  wallHeight: 3,
  layout: [
    '######################',
    '#mmmmmmmmmmmmmmmmmmmm#',
    '#mmmmmmmmmmmmmmmmmmmm#',
    '#mm~~mmmmmmmmmmmm~~mm#',
    '#mm~~mmmmmmmmmmmm~~mm#',
    '#mmmmmmmmmmmmmmmmmmmm#',
    '#mmmmmmmmmrrrrmmmmmmm#',
    '#mmmmmmmmmrrrrmmmmmmm#',
    '#mmmmmmmmmmmmmmmmmmmm#',
    '#mm~~mmmmmmmmmmmm~~mm#',
    '#mm~~mmmmmmmmmmmm~~mm#',
    '#mmmmmmmmmmmmmmmmmmmm#',
    '#mmmmmmmmmmmmmmmmmmmm#',
    '#lmmmmmmmmmmmmmmmmmml#',
    '#pppppppppppppppppppp#',
    'eeeeeeeeeeeeeeeeeeeeee',
    'eeeeeeeeeeeeeeeeeeeeee',
  ],
};

/* ── Slum Market · West Quadrant ──────────────────────────────────────────
 * An open bazaar ringed by tenements. A drainage channel (fed by Thornhall)
 * cuts off the east alley; a single bridge leads over it to the storerooms
 * behind Nassit's stall.
 */
maps.slum_market = {
  wallHeight: 1,
  layout: [
    '########################',
    '#......................#',
    '#......................#',
    '#......................#',
    '#......................#',
    '#..................~####',
    '#..................~www#',
    '#..................~www#',
    '#.................g~www#',
    '#.................g~www#',
    '#.................g.bww#',
    '#.................g~www#',
    '#.................g~www#',
    '#..................~#w##',
    '#..................~www#',
    '#..................~www#',
    '#..................~www#',
    '########################',
  ],
};

/* ── Resistance Hideout · beneath the western slums ──────────────────────
 * Interrogation room west, training floor east, planning hall in marble,
 * bunks and armory below, and a lantern-lit entrance corridor.
 */
maps.resistance_hideout = {
  wallHeight: 2,
  layout: [
    '######################',
    '#ssssss#wwwwww#rrrrrr#',
    '#ssssss#wwwwww#rrrrrr#',
    '#ssssss#wwwwww#rrrrrr#',
    '#ssssss#wwwwww#rrrrrr#',
    '#ssssssswwwwwwrrrrrrr#',
    '#ssssssssssssssssssss#',
    '#ssssssssssssssssssss#',
    '#mmmmmmmmmmmmmmmmmmmm#',
    '#mmmmmmmmmmmmmmmmmmmm#',
    '#ssssssssssssssssssss#',
    '#ssssss#ssssss#ssssss#',
    '#ssssss#ssssss#ssssss#',
    '#ssssss#ssssss#ssssss#',
    '#ssssssssssssssssssss#',
    '#ssssssssssssssssssss#',
    '#llllllllllllllllllll#',
    '######################',
  ],
};

/* ── East Wall · industrial margin ────────────────────────────────────────
 * The Wall dominates the north edge, six tiles tall, broken only by the
 * recessed gate with its rune. Warehouses flank the yard; storm water
 * floods the low ground.
 */
maps.east_wall = {
  wallHeight: 6,
  layout: [
    '############################',
    '############################',
    '############rr##############',
    '####wwwwwwwwwwwwwwwwwwww####',
    '####wwwwwwwwwwwwwwwwwwww####',
    '#wwwwwwwwwwwwwwwwwwwwwwwwww#',
    '#wwwwwwwwwwwwwwwwwwwwwwwwww#',
    '#wwwwwwwwwwwwwwwwwwwwwwwwww#',
    '#wwwwwwwwwwwwwwwwwwwwwwwwww#',
    '#wwwwwwwwwwwwwwwwwwwwwwwwww#',
    '#wwwwwwwwwwwwwwwwwwwwwwwwww#',
    '#wwwwwwwwwwwwwwwwwwwwwwwwww#',
    '#ww~~~~wwwwwwwwwwww~~~~wwww#',
    '#ww~~~~wwwwwwwwwwww~~~~wwww#',
    '#wwwwwwwwwwwwwwwwwwwwwwwwww#',
    '#wwwwwwwwwwwwwwwwwwwwwwwwww#',
    '#llwwwwwwwwwwwwwwwwwwwwllww#',
    '############################',
  ],
};

for (const [id, def] of Object.entries(maps)) {
  const rows = def.layout;
  const width = rows[0].length;
  rows.forEach((row, y) => {
    if (row.length !== width) {
      throw new Error(`${id}: row ${y} is ${row.length} cells, expected ${width} (${row})`);
    }
  });
  const cells = [];
  const heights = [];
  for (const row of rows) {
    const cellRow = [];
    const heightRow = [];
    for (const ch of row) {
      const entry = LEGEND[ch];
      if (!entry) throw new Error(`${id}: unknown legend char "${ch}"`);
      cellRow.push(entry.tile);
      heightRow.push(ch === '#' ? def.wallHeight : entry.h);
    }
    cells.push(cellRow);
    heights.push(heightRow);
  }
  const dir = join(root, 'maps', id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'cells.json'), JSON.stringify(cells, null, 2) + '\n');
  writeFileSync(join(dir, 'heights.json'), JSON.stringify(heights, null, 2) + '\n');
  console.log(`${id}: ${width}x${rows.length}`);
}
