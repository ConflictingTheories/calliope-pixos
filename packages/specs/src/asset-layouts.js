/**
 * Canonical PixoSpritz Asset Layout Contracts (Single Source of Truth)
 *
 * Shared across `pixospritz-specs`, `pixospritz-editor`, AI asset pipelines,
 * and pre-commit asset validation gates.
 */

export const CHROMA_KEYS = Object.freeze({
  DEFAULT: '#FF00FF',
  ALT_GREEN: '#00FF00',
});

export const TILESET_SEMANTIC_SLOTS = Object.freeze({
  FLOOR_PRIMARY: { col: 0, row: 0, role: 'floor' },
  FLOOR_ALT: { col: 1, row: 0, role: 'floor' },
  FLOOR_TRIM: { col: 2, row: 0, role: 'floor' },
  FLOOR_BASE_PANEL: { col: 3, row: 0, role: 'base_panel' },
  FLOOR_GEO_NEUTRAL: { col: 4, row: 0, role: 'geo' },
  CLIFF_PRIMARY: { col: 0, row: 1, role: 'cliff' },
  CLIFF_ALT: { col: 1, row: 1, role: 'cliff' },
  CLIFF_CAP: { col: 2, row: 1, role: 'cliff' },
  CLIFF_SHADOW: { col: 3, row: 1, role: 'cliff' },
  STAIRS_N: { col: 0, row: 2, role: 'stairs' },
  STAIRS_E: { col: 1, row: 2, role: 'stairs' },
  STAIRS_S: { col: 2, row: 2, role: 'stairs' },
  STAIRS_W: { col: 3, row: 2, role: 'stairs' },
  LIQUID_FRAME_0: { col: 0, row: 3, role: 'liquid' },
  LIQUID_FRAME_1: { col: 1, row: 3, role: 'liquid' },
  LIQUID_FRAME_2: { col: 2, row: 3, role: 'liquid' },
  LIQUID_FRAME_3: { col: 3, row: 3, role: 'liquid' },
});

export const ASSET_LAYOUTS = Object.freeze({
  tacticalUnitSprite: Object.freeze({
    id: 'tacticalUnitSprite',
    label: 'Tactical Unit Sprite (HD-2D)',
    frameWidth: 64,
    frameHeight: 96,
    footBaselineY: 88,
    anchor: Object.freeze([0.5, 0.9167]),
    cols: 4,
    minFrames: 4,
    maxFrames: 6,
    views: Object.freeze(['SE', 'NE']),
    mirrorDiagonals: true,
    poses: Object.freeze([
      'idle',
      'walk',
      'jump',
      'lift',
      'throw',
      'attack',
      'skill',
      'hit',
      'weak',
    ]),
    filter: 'NEAREST',
    transparentBackground: true,
    maxPaletteColors: 32,
    validation: Object.freeze({
      minOpaqueRatio: 0.03,
      maxOpaqueRatio: 0.85,
      maxFootYVariancePx: 2,
      requireTransparentCorners: true,
    }),
  }),

  hubNpcSprite: Object.freeze({
    id: 'hubNpcSprite',
    label: 'Compact Hub / NPC Sprite',
    frameWidth: 32,
    frameHeight: 48,
    footBaselineY: 44,
    anchor: Object.freeze([0.5, 0.9167]),
    cols: 4,
    rows: 8,
    directions: Object.freeze(['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']),
    mirrorDiagonals: false,
    filter: 'NEAREST',
    transparentBackground: true,
    maxPaletteColors: 32,
    validation: Object.freeze({
      minOpaqueRatio: 0.03,
      maxOpaqueRatio: 0.85,
      maxFootYVariancePx: 2,
      requireTransparentCorners: true,
    }),
  }),

  largeBossSprite: Object.freeze({
    id: 'largeBossSprite',
    label: 'Large Boss / Monster Sprite',
    frameWidth: 128,
    frameHeight: 128,
    footBaselineY: 116,
    anchor: Object.freeze([0.5, 0.90625]),
    cols: 4,
    minFrames: 4,
    maxFrames: 6,
    views: Object.freeze(['SE', 'NE']),
    mirrorDiagonals: true,
    filter: 'NEAREST',
    transparentBackground: true,
    maxPaletteColors: 48,
    validation: Object.freeze({
      minOpaqueRatio: 0.03,
      maxOpaqueRatio: 0.85,
      maxFootYVariancePx: 2,
      requireTransparentCorners: true,
    }),
  }),

  tilesetAtlas: Object.freeze({
    id: 'tilesetAtlas',
    label: '3D Block Tileset Atlas',
    sheetWidth: 512,
    sheetHeight: 512,
    tileWidth: 64,
    tileHeight: 64,
    cols: 8,
    rows: 8,
    uvInsetTexels: 0.25,
    filter: 'NEAREST',
    transparentBackground: false,
    semanticSlots: TILESET_SEMANTIC_SLOTS,
  }),

  expressionPortrait: Object.freeze({
    id: 'expressionPortrait',
    label: 'Expression Portrait Sheet',
    sheetWidth: 1024,
    sheetHeight: 512,
    cellWidth: 256,
    cellHeight: 256,
    cols: 4,
    rows: 2,
    expressions: Object.freeze([
      'neutral',
      'smile',
      'angry',
      'shocked',
      'smirk',
      'sad',
      'annoyed',
      'determined',
    ]),
    facing: '3/4-left',
    transparentBackground: true,
  }),

  battleCutIn: Object.freeze({
    id: 'battleCutIn',
    label: 'Battle / Dialogue Cut-In',
    width: 1024,
    height: 320,
    transparentBackground: true,
  }),

  cutsceneBackdrop: Object.freeze({
    id: 'cutsceneBackdrop',
    label: 'Cutscene Backdrop (16:9)',
    width: 1280,
    height: 720,
    aspectRatio: '16:9',
    transparentBackground: false,
    forbidCharacters: true,
    forbidUI: true,
    forbidText: true,
  }),

  vfxFlipbook: Object.freeze({
    id: 'vfxFlipbook',
    label: 'VFX Flipbook Strip',
    sheetWidth: 1024,
    sheetHeight: 128,
    frameWidth: 128,
    frameHeight: 128,
    cols: 8,
    rows: 1,
    blendMode: 'additive',
    transparentBackground: true,
  }),

  audioBgm: Object.freeze({
    id: 'audioBgm',
    label: 'Background Music',
    formats: Object.freeze(['ogg', 'mp3', 'wav', 'xm']),
    channel: 'music',
    requiresLoopMetadata: true,
  }),

  audioSfx: Object.freeze({
    id: 'audioSfx',
    label: 'Sound Effect',
    formats: Object.freeze(['wav']),
    channel: 'sfx',
    maxLeadingSilenceMs: 5,
  }),
});

/**
 * Look up a canonical asset layout contract by key or common alias.
 * @param {string} key
 * @returns {object|null}
 */
export function getAssetLayout(key) {
  if (!key) return null;
  if (ASSET_LAYOUTS[key]) return ASSET_LAYOUTS[key];
  const aliases = {
    character: 'tacticalUnitSprite',
    tactical: 'tacticalUnitSprite',
    unit: 'tacticalUnitSprite',
    npc: 'hubNpcSprite',
    hub: 'hubNpcSprite',
    boss: 'largeBossSprite',
    monster: 'largeBossSprite',
    tileset: 'tilesetAtlas',
    portrait: 'expressionPortrait',
    cutin: 'battleCutIn',
    backdrop: 'cutsceneBackdrop',
    vfx: 'vfxFlipbook',
    bgm: 'audioBgm',
    sfx: 'audioSfx',
  };
  const resolved = aliases[String(key).toLowerCase()];
  return resolved ? ASSET_LAYOUTS[resolved] : null;
}

export default ASSET_LAYOUTS;
