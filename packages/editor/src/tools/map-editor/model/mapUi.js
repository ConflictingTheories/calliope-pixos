/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – Map UI helpers
 * Small, render-free helpers shared by the map toolbar, tile palette and
 * the inline inspectors. Kept apart from the editor component so they can
 * be unit-tested and so the sidebar stays readable.
 */

/**
 * Pick the image a thumbnail should paint from.
 *
 * A tile is a list of layers; each layer names a texture. The texture maps
 * to an atlas `[col,row]` in the tileset, and the atlas image is the
 * tileset's `src`. When there is no atlas (or the atlas is not loadable)
 * callers can fall back to per-texture image files in `imagePathsByTexture`.
 *
 * @param {Array<{texture:string}>} layers
 * @param {Record<string, any>} tileset
 * @param {string|null} atlasPath
 * @returns {{texture:string|null, col:number, row:number, atlas:string|null}|null}
 */
export function primaryTextureForTile(layers, tileset, atlasPath) {
  if (!Array.isArray(layers) || layers.length === 0) return null;
  // The last layer is the topmost surface — that is what the user sees.
  for (let i = layers.length - 1; i >= 0; i--) {
    const texture = layers[i]?.texture;
    if (!texture) continue;
    const pos = tileset?.textures?.[texture];
    if (Array.isArray(pos)) {
      return { texture, col: Number(pos[0]) || 0, row: Number(pos[1]) || 0, atlas: atlasPath };
    }
    return { texture, col: 0, row: 0, atlas: null };
  }
  return null;
}

/** Human-readable direction label for placement facing. */
export const FACINGS = [
  { value: 'Down', label: 'Down (south)' },
  { value: 'Up', label: 'Up (north)' },
  { value: 'Left', label: 'Left (west)' },
  { value: 'Right', label: 'Right (east)' },
];

/** Map layer order — bottom to top. Also the legend in the status bar. */
export const LAYER_LEGEND = [
  { key: 'sprites', label: 'Sprite', color: '#5fd38d' },
  { key: 'objects', label: 'Object', color: '#6aa9ff' },
  { key: 'portals', label: 'Portal', color: '#c084fc' },
  { key: 'animatedTiles', label: 'Animated', color: '#e8c65a' },
  { key: 'lights', label: 'Light', color: '#ffb86b' },
];

/** Display labels for map editor mode pills. */
const EDITOR_MODE_LABELS = Object.freeze({
  animatedTiles: 'Animated',
  attributes: 'Cells',
  triggers: 'Logic',
  skybox: 'Sky & Mode',
});

/** Contextual instruction hints per map editor mode. */
const EDITOR_MODE_HINTS = Object.freeze({
  sprites: 'Click empty cell to add actor · click marker to edit scripts',
  objects: 'Click empty cell to place prop · click marker to edit behaviors',
  portals: 'Click cell to place doorway · click purple marker to link map',
  lights: 'Click cell to place light · click amber marker to tune color',
  attributes: 'Click any cell to edit walkability, geo panels & events',
});

/**
 * Returns the short toolbar badge label for the active map editor mode.
 * @param {string} editorMode
 * @returns {string}
 */
export function getEditorModeLabel(editorMode) {
  return EDITOR_MODE_LABELS[editorMode] || editorMode;
}

/**
 * Returns the contextual toolbar hint text for the active mode and brush tool.
 * @param {string} editorMode
 * @param {string} currentTool
 * @returns {string}
 */
export function getEditorModeHint(editorMode, currentTool) {
  if (editorMode === 'tiles') {
    if (currentTool === 'select') return 'Click any entity or cell in the preview to inspect';
    if (currentTool === 'pick') return 'Click any tile to sample its type and height';
    if (currentTool === 'erase') return 'Click/drag to clear tiles';
    return 'Click/drag to paint · Alt+Click to inspect any entity';
  }
  if (currentTool === 'select') {
    return 'Click any entity, sprite, object, or cell in the preview to inspect';
  }
  if (currentTool === 'pick') {
    return 'Click an existing item in the viewport to sample its asset and settings';
  }
  if (currentTool === 'erase') {
    return 'Click an existing item in the viewport to remove it';
  }
  return EDITOR_MODE_HINTS[editorMode] || 'Edit map-wide settings in the left dock';
}

/**
 * Canvas thumbnail renderer for the tile palette. Draws every layer of a
 * tile (bottom-up) from the atlas image, cropping to the texture cell.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {{layers:Array, tileset:Object, atlas:HTMLImageElement|null, imageForTexture?:Function}} opts
 */
export function drawTileThumbnail(canvas, { layers, tileset, atlas, imageForTexture }) {
  if (!canvas) return;
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, size, size);
  const tileSize = Number(tileset?.tileSize) || 16;
  const hasLayers = Array.isArray(layers) && layers.length > 0;
  if (!hasLayers) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, 0, size, size);
    return;
  }
  for (const layer of layers) {
    const texture = layer?.texture;
    if (!texture) continue;
    const img = atlas || (imageForTexture ? imageForTexture(texture) : null);
    const pos = tileset?.textures?.[texture];
    if (img && Array.isArray(pos) && img.complete && img.naturalWidth) {
      const sheetW = Number(tileset?.sheetSize?.[0]) || img.naturalWidth;
      const scale = img.naturalWidth / sheetW;
      const sx = Number(pos[0]) * tileSize * scale;
      const sy = Number(pos[1]) * tileSize * scale;
      const sw = tileSize * scale;
      const sh = tileSize * scale;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);
    } else {
      // No atlas for this texture: deterministic placeholder so tiles are
      // still distinguishable in the palette.
      ctx.fillStyle = hashColor(texture);
      ctx.globalAlpha = 0.35;
      ctx.fillRect(0, 0, size, size);
      ctx.globalAlpha = 1;
    }
  }
}

/**
 * @param {string} text - Text.
 * @returns {string}
 */
function hashColor(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `hsl(${hue} 60% 55%)`;
}
