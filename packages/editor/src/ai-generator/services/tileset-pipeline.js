/**
 * Semantic Tileset Atlas Pipeline for PixoSpritz 3D Block Terrain
 *
 * Implements:
 * 1. Toroidal seamless edge blending (`makeSeamlessTile`)
 * 2. 4-frame phase-shifted animated liquid synthesis (`synthesizeLiquidFrames`)
 * 3. Canonical 512x512 (8x8 of 64x64) semantic atlas packing (`packSemanticTilesetAtlas`)
 */

import { ASSET_LAYOUTS, TILESET_SEMANTIC_SLOTS } from 'pixospritz-specs/asset-layouts';

/**
 * Apply toroidal seamless edge blending to a tile RGBA buffer so opposite edges tile cleanly.
 * @param {[number, number, number, number]} rgba - RGBA.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {number} [blendMargin] - Blend margin.
 * @returns {Uint8ClampedArray}
 */
export function makeSeamlessTile(rgba, width, height, blendMargin = 8) {
  const out = new Uint8ClampedArray(rgba);
  const m = Math.max(1, Math.min(blendMargin, Math.floor(Math.min(width, height) / 4)));

  // Horizontal seam blend
  for (let y = 0; y < height; y++) {
    for (let i = 0; i < m; i++) {
      const t = (i + 1) / (m + 1);
      const lx = i;
      const rx = width - 1 - i;
      const li = (y * width + lx) * 4;
      const ri = (y * width + rx) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const lVal = rgba[li + ch];
        const rVal = rgba[ri + ch];
        const mid = (lVal + rVal) * 0.5;
        out[li + ch] = Math.round(mid * (1 - t) + lVal * t);
        out[ri + ch] = Math.round(mid * (1 - t) + rVal * t);
      }
      out[li + 3] = 255;
      out[ri + 3] = 255;
    }
  }

  // Vertical seam blend
  const pass1 = new Uint8ClampedArray(out);
  for (let x = 0; x < width; x++) {
    for (let i = 0; i < m; i++) {
      const t = (i + 1) / (m + 1);
      const ty = i;
      const by = height - 1 - i;
      const ti = (ty * width + x) * 4;
      const bi = (by * width + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const tVal = pass1[ti + ch];
        const bVal = pass1[bi + ch];
        const mid = (tVal + bVal) * 0.5;
        out[ti + ch] = Math.round(mid * (1 - t) + tVal * t);
        out[bi + ch] = Math.round(mid * (1 - t) + bVal * t);
      }
      out[ti + 3] = 255;
      out[bi + 3] = 255;
    }
  }

  return out;
}

/**
 * Synthesize `frameCount` (default 4) seamlessly looping liquid animation frames
 * via horizontal phase-shift + sinusoidal ripple highlight modulation.
 * @param {[number, number, number, number]} rgba - RGBA.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {number} [frameCount] - Frame count.
 * @returns {Array<any>}
 */
export function synthesizeLiquidFrames(rgba, width, height, frameCount = 4) {
  const frames = [];
  for (let f = 0; f < frameCount; f++) {
    const buf = new Uint8ClampedArray(width * height * 4);
    const shiftX = Math.round((f / frameCount) * width);
    const phase = (f / frameCount) * Math.PI * 2;
    for (let y = 0; y < height; y++) {
      const wave = Math.round(Math.sin(phase + (y / height) * Math.PI * 2) * 2);
      for (let x = 0; x < width; x++) {
        const sx = (x + shiftX + wave + width * 4) % width;
        const srcIdx = (y * width + sx) * 4;
        const dstIdx = (y * width + x) * 4;
        const shimmer = Math.round(Math.sin(phase + (x / width) * Math.PI * 4) * 10);
        buf[dstIdx] = Math.max(0, Math.min(255, rgba[srcIdx] + shimmer));
        buf[dstIdx + 1] = Math.max(0, Math.min(255, rgba[srcIdx + 1] + shimmer));
        buf[dstIdx + 2] = Math.max(0, Math.min(255, rgba[srcIdx + 2] + shimmer));
        buf[dstIdx + 3] = 255;
      }
    }
    frames.push(buf);
  }
  return frames;
}

/**
 * Creates solid tile.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {[number, number, number]} rgb - RGB.
 * @returns {Uint8ClampedArray}
 */
function makeSolidTile(width, height, rgb) {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    buf[i * 4] = rgb[0];
    buf[i * 4 + 1] = rgb[1];
    buf[i * 4 + 2] = rgb[2];
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

/**
 * Handles blit tile.
 * @param {*} atlas - Atlas.
 * @param {number} atlasW - Atlas w.
 * @param {*} tileRgba - Tile RGBA.
 * @param {number} tileW - Tile w.
 * @param {number} tileH - Tile h.
 * @param {number} col - Col.
 * @param {number} row - Row.
 */
function blitTile(atlas, atlasW, tileRgba, tileW, tileH, col, row) {
  const ox = col * tileW;
  const oy = row * tileH;
  for (let y = 0; y < tileH; y++) {
    for (let x = 0; x < tileW; x++) {
      const si = (y * tileW + x) * 4;
      const di = ((oy + y) * atlasW + (ox + x)) * 4;
      atlas[di] = tileRgba[si];
      atlas[di + 1] = tileRgba[si + 1];
      atlas[di + 2] = tileRgba[si + 2];
      atlas[di + 3] = 255;
    }
  }
}

/**
 * Pack individual seamless material tiles into the canonical 512x512 (8x8 of 64x64)
 * semantic tileset atlas matching `TILESET_SEMANTIC_SLOTS` and `tileset.json`.
 * @param {string} [materials] - Materials.
 * @param {*} [layout] - Layout.
 * @returns {{ rgba: Uint8ClampedArray, width: any, height: any }}
 */
export function packSemanticTilesetAtlas(materials = {}, layout = ASSET_LAYOUTS.tilesetAtlas) {
  const { sheetWidth, sheetHeight, tileWidth, tileHeight } = layout;
  const atlas = new Uint8ClampedArray(sheetWidth * sheetHeight * 4);

  const floor = makeSeamlessTile(
    materials.floor || makeSolidTile(tileWidth, tileHeight, [92, 82, 108]),
    tileWidth,
    tileHeight
  );
  const floorAlt = makeSeamlessTile(
    materials.floorAlt || makeSolidTile(tileWidth, tileHeight, [78, 70, 96]),
    tileWidth,
    tileHeight
  );
  const trim = makeSeamlessTile(
    materials.trim || makeSolidTile(tileWidth, tileHeight, [130, 118, 148]),
    tileWidth,
    tileHeight
  );
  const basePanel = materials.basePanel || makeSolidTile(tileWidth, tileHeight, [120, 64, 180]);
  const cliff = makeSeamlessTile(
    materials.cliff || makeSolidTile(tileWidth, tileHeight, [58, 48, 68]),
    tileWidth,
    tileHeight
  );
  const cliffAlt = makeSeamlessTile(
    materials.cliffAlt || makeSolidTile(tileWidth, tileHeight, [48, 40, 58]),
    tileWidth,
    tileHeight
  );
  const stairs = materials.stairs || makeSolidTile(tileWidth, tileHeight, [110, 100, 126]);
  const liquidBase = makeSeamlessTile(
    materials.liquid || makeSolidTile(tileWidth, tileHeight, [42, 118, 196]),
    tileWidth,
    tileHeight
  );
  const liquidFrames = synthesizeLiquidFrames(liquidBase, tileWidth, tileHeight, 4);

  blitTile(
    atlas,
    sheetWidth,
    floor,
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.FLOOR_PRIMARY.col,
    TILESET_SEMANTIC_SLOTS.FLOOR_PRIMARY.row
  );
  blitTile(
    atlas,
    sheetWidth,
    floorAlt,
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.FLOOR_ALT.col,
    TILESET_SEMANTIC_SLOTS.FLOOR_ALT.row
  );
  blitTile(
    atlas,
    sheetWidth,
    trim,
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.FLOOR_TRIM.col,
    TILESET_SEMANTIC_SLOTS.FLOOR_TRIM.row
  );
  blitTile(
    atlas,
    sheetWidth,
    basePanel,
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.FLOOR_BASE_PANEL.col,
    TILESET_SEMANTIC_SLOTS.FLOOR_BASE_PANEL.row
  );
  blitTile(
    atlas,
    sheetWidth,
    cliff,
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.CLIFF_PRIMARY.col,
    TILESET_SEMANTIC_SLOTS.CLIFF_PRIMARY.row
  );
  blitTile(
    atlas,
    sheetWidth,
    cliffAlt,
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.CLIFF_ALT.col,
    TILESET_SEMANTIC_SLOTS.CLIFF_ALT.row
  );
  blitTile(
    atlas,
    sheetWidth,
    stairs,
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.STAIRS_N.col,
    TILESET_SEMANTIC_SLOTS.STAIRS_N.row
  );
  blitTile(
    atlas,
    sheetWidth,
    stairs,
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.STAIRS_E.col,
    TILESET_SEMANTIC_SLOTS.STAIRS_E.row
  );
  blitTile(
    atlas,
    sheetWidth,
    stairs,
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.STAIRS_S.col,
    TILESET_SEMANTIC_SLOTS.STAIRS_S.row
  );
  blitTile(
    atlas,
    sheetWidth,
    stairs,
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.STAIRS_W.col,
    TILESET_SEMANTIC_SLOTS.STAIRS_W.row
  );
  blitTile(
    atlas,
    sheetWidth,
    liquidFrames[0],
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.LIQUID_FRAME_0.col,
    TILESET_SEMANTIC_SLOTS.LIQUID_FRAME_0.row
  );
  blitTile(
    atlas,
    sheetWidth,
    liquidFrames[1],
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.LIQUID_FRAME_1.col,
    TILESET_SEMANTIC_SLOTS.LIQUID_FRAME_1.row
  );
  blitTile(
    atlas,
    sheetWidth,
    liquidFrames[2],
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.LIQUID_FRAME_2.col,
    TILESET_SEMANTIC_SLOTS.LIQUID_FRAME_2.row
  );
  blitTile(
    atlas,
    sheetWidth,
    liquidFrames[3],
    tileWidth,
    tileHeight,
    TILESET_SEMANTIC_SLOTS.LIQUID_FRAME_3.col,
    TILESET_SEMANTIC_SLOTS.LIQUID_FRAME_3.row
  );

  const tilesetJson = {
    sheetSize: [sheetWidth, sheetHeight],
    tileSize: [tileWidth, tileHeight],
    uvInsetTexels: layout.uvInsetTexels,
    semanticSlots: TILESET_SEMANTIC_SLOTS,
  };

  return { rgba: atlas, width: sheetWidth, height: sheetHeight, tilesetJson };
}
