/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Deterministic fallback tileset, cell grid, placeholder texture, and naming helpers
 * for AI game package generation.
 */

/**
 * Create a simple placeholder tileset texture (minimal valid 1x1 PNG)
 * used as fallback when AI texture generation fails.
 * @returns {string} Base64 image data
 */
export function createPlaceholderTilesetTexture() {
  const minimalPng =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  console.warn('[GameOrchestrator] Using placeholder tileset - AI generation failed');
  return minimalPng;
}

/**
 * Generate a complete tileset with all required files:
 * tileset.json, geometry.json, and tiles.json.
 * @returns {{ tileset: Record<string, any>, geometry: Record<string, any>, tiles: Record<string, any> }}
 */
export function generateCompleteTileset() {
  const geometry = {
    FLAT_ALL: {
      vertices: [
        [
          [0, 1, 0],
          [1, 1, 0],
          [1, 0, 0],
        ],
        [
          [0, 1, 0],
          [1, 0, 0],
          [0, 0, 0],
        ],
      ],
      surfaces: [
        [
          [0, 1],
          [1, 1],
          [1, 0],
        ],
        [
          [0, 1],
          [1, 0],
          [0, 0],
        ],
      ],
      type: 15,
    },
    FLAT_NONE: {
      vertices: [
        [
          [0, 1, 0],
          [1, 1, 0],
          [1, 0, 0],
        ],
        [
          [0, 1, 0],
          [1, 0, 0],
          [0, 0, 0],
        ],
      ],
      surfaces: [
        [
          [0, 1],
          [1, 1],
          [1, 0],
        ],
        [
          [0, 1],
          [1, 0],
          [0, 0],
        ],
      ],
      type: 0,
    },
    WALL_T: {
      vertices: [
        [
          [0, 0, 0],
          [1, 0, 0],
          [1, 0, 1],
        ],
        [
          [0, 0, 0],
          [1, 0, 1],
          [0, 0, 1],
        ],
      ],
      surfaces: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
        ],
        [
          [0, 0],
          [1, 1],
          [0, 1],
        ],
      ],
      type: 2,
    },
    WALL_B: {
      vertices: [
        [
          [0, 1, 0],
          [1, 1, 0],
          [1, 1, 1],
        ],
        [
          [0, 1, 0],
          [1, 1, 1],
          [0, 1, 1],
        ],
      ],
      surfaces: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
        ],
        [
          [0, 0],
          [1, 1],
          [0, 1],
        ],
      ],
      type: 8,
    },
    WALL_L: {
      vertices: [
        [
          [0, 0, 0],
          [0, 1, 0],
          [0, 1, 1],
        ],
        [
          [0, 0, 0],
          [0, 1, 1],
          [0, 0, 1],
        ],
      ],
      surfaces: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
        ],
        [
          [0, 0],
          [1, 1],
          [0, 1],
        ],
      ],
      type: 1,
    },
    WALL_R: {
      vertices: [
        [
          [1, 0, 0],
          [1, 1, 0],
          [1, 1, 1],
        ],
        [
          [1, 0, 0],
          [1, 1, 1],
          [1, 0, 1],
        ],
      ],
      surfaces: [
        [
          [0, 0],
          [1, 0],
          [1, 1],
        ],
        [
          [0, 0],
          [1, 1],
          [0, 1],
        ],
      ],
      type: 4,
    },
  };

  const tileset = {
    name: 'common',
    src: 'tileset.png',
    sheetSize: [1024, 1024],
    sheetOffsetX: 0,
    sheetOffsetY: 0,
    tileSize: 64,
    bgColor: [32, 62, 88],
    textures: {
      FLOOR: [1, 1],
      FLOOR_BR: [2, 2],
      FLOOR_R: [2, 1],
      FLOOR_TR: [2, 0],
      FLOOR_T: [1, 0],
      FLOOR_TL: [0, 0],
      FLOOR_L: [0, 1],
      FLOOR_BL: [0, 2],
      FLOOR_B: [1, 2],
      WALL: [1, 5],
      EMPTY: [0, 5],
      EMPTY_T: [1, 4],
      EMPTY_B: [1, 6],
      EMPTY_L: [0, 5],
      EMPTY_R: [2, 5],
      EMPTY_TL: [0, 4],
      EMPTY_TR: [2, 4],
      EMPTY_BL: [0, 6],
      EMPTY_BR: [2, 6],
      EMPTY_CTL: [3, 0],
      EMPTY_CTR: [4, 0],
      EMPTY_CBL: [3, 1],
      EMPTY_CBR: [4, 1],
    },
  };

  const tiles = {
    FLOOR: ['FLAT_ALL', 'FLOOR', 0],
    WATER: ['FLAT_NONE', 'FLOOR', -1.5],
    EMPTY: ['FLAT_ALL', 'EMPTY', 2],

    N_WALL: ['WALL_T', 'WALL', 2, 'FLAT_ALL', 'EMPTY_B', 2],
    S_WALL: ['WALL_B', 'WALL', 2, 'FLAT_ALL', 'EMPTY_T', 2],
    L_WALL: ['WALL_L', 'WALL', 2, 'FLAT_ALL', 'EMPTY_R', 2],
    R_WALL: ['WALL_R', 'WALL', 2, 'FLAT_ALL', 'EMPTY_L', 2],

    NLW_CORNER: ['FLAT_ALL', 'EMPTY_CTL', 2],
    NRW_CORNER: ['FLAT_ALL', 'EMPTY_CTR', 2],
    SLW_CORNER: ['FLAT_ALL', 'EMPTY_CBL', 2],
    SRW_CORNER: ['FLAT_ALL', 'EMPTY_CBR', 2],

    EDGE: [
      'WALL_R',
      'WALL',
      2,
      'WALL_B',
      'WALL',
      2,
      'WALL_L',
      'WALL',
      2,
      'WALL_T',
      'WALL',
      2,
      'FLAT_ALL',
      'FLOOR',
      2,
    ],
    PILLAR: [
      'WALL_R',
      'WALL',
      2,
      'WALL_B',
      'WALL',
      2,
      'WALL_L',
      'WALL',
      2,
      'WALL_T',
      'WALL',
      2,
      'FLAT_ALL',
      'EMPTY',
      2,
    ],
  };

  return { tileset, geometry, tiles };
}

/**
 * Generate simple walled room cells grid.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @returns {Array<Array<string>>}
 */
export function generateSimpleCells(width, height) {
  const cells = [];

  for (let y = 0; y < height; y++) {
    const row = [];
    for (let x = 0; x < width; x++) {
      if (y === 0) {
        row.push('N_WALL');
      } else if (y === height - 1) {
        row.push('S_WALL');
      } else if (x === 0) {
        row.push('L_WALL');
      } else if (x === width - 1) {
        row.push('R_WALL');
      } else {
        row.push('FLOOR');
      }
    }
    cells.push(row);
  }

  cells[0][0] = 'NLW_CORNER';
  cells[0][width - 1] = 'NRW_CORNER';
  cells[height - 1][0] = 'SLW_CORNER';
  cells[height - 1][width - 1] = 'SRW_CORNER';

  return cells;
}

/**
 * Sanitize a name for use as filename/ID.
 * @param {string} name - Name.
 * @returns {string}
 */
export function sanitizeName(name) {
  if (!name) return 'unnamed';
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 32);
}
