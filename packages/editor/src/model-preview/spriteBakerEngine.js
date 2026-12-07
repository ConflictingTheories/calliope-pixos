/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – 3D-to-HD-2D Sprite Baker Engine
 * ---------------------------------------------------------------
 * Pure browser-side (WebGL2 + Canvas 2D) baking utilities that
 * bring the Blender `RPG Maker Character-Pixeled.blend` workflow
 * directly into the PixoSpritz Editor IDE:
 *  - 4-way and 8-way turntable direction conventions
 *  - Crisp pixelation, alpha thresholding, cel/palette quantization,
 *    1px dark hue-shifted outlines, and ambient ground shadows
 *  - PixoSpritz v2 sprite JSON generator (sheetSize, tileSize,
 *    worldSize, directions, frames, named animations)
 *  - Headless Blender CLI command generator for .blend / .fbx models
 */

export const DIRECTIONS_4 = [
  { id: 'S', angleDeg: 0, label: 'South (Front)' },
  { id: 'W', angleDeg: 90, label: 'West (Left)' },
  { id: 'E', angleDeg: 270, label: 'East (Right)' },
  { id: 'N', angleDeg: 180, label: 'North (Back)' },
];

export const DIRECTIONS_8 = [
  { id: 'S', angleDeg: 0, label: 'South' },
  { id: 'SW', angleDeg: 45, label: 'South-West' },
  { id: 'W', angleDeg: 90, label: 'West' },
  { id: 'NW', angleDeg: 135, label: 'North-West' },
  { id: 'N', angleDeg: 180, label: 'North' },
  { id: 'NE', angleDeg: 225, label: 'North-East' },
  { id: 'E', angleDeg: 270, label: 'East' },
  { id: 'SE', angleDeg: 315, label: 'South-East' },
];

export const BAKER_SIZE_PRESETS = [
  { label: '32×32 Retro', w: 32, h: 32 },
  { label: '48×64 Compact', w: 48, h: 64 },
  { label: '64×64 Square', w: 64, h: 64 },
  { label: '64×96 Disgaea', w: 64, h: 96 },
  { label: '96×128 HD-2D', w: 96, h: 128 },
  { label: '128×128 Hi-Res', w: 128, h: 128 },
  { label: '128×160 Boss HD', w: 128, h: 160 },
  { label: '256×256 Ultra', w: 256, h: 256 },
];

export function getDirectionList(dirCount = 4) {
  return Number(dirCount) === 8 ? DIRECTIONS_8 : DIRECTIONS_4;
}

export function sanitizeSpriteId(raw) {
  return (
    String(raw || 'baked_character')
      .trim()
      .toLowerCase()
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'baked_character'
  );
}

/**
 * Applies HD-2D pixel-art post-processing to a single RGBA frame buffer:
 *  - Crisp alpha cutout (eliminates fuzzy AA halos)
 *  - Optional cel-shade / posterize color quantization
 *  - Optional 1px dark hue-shifted silhouette outline
 *  - Optional ambient ground shadow ellipse
 *
 * Pure function operating on Uint8ClampedArray / Uint8Array (testable in Node).
 */
export function stylizeSpriteFrame(rgba, width, height, opts = {}) {
  const {
    alphaThreshold = 110,
    posterizeLevels = 0,
    outline = true,
    outlineColor = [20, 22, 34, 255],
    groundShadow = true,
  } = opts;

  const out = new Uint8ClampedArray(rgba.length);
  const quantStep = posterizeLevels > 1 ? 255 / (posterizeLevels - 1) : 0;

  // Pass 1: Crisp alpha threshold + optional cel/palette quantization
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a < alphaThreshold) {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 0;
      out[i + 3] = 0;
      continue;
    }
    let r = rgba[i];
    let g = rgba[i + 1];
    let b = rgba[i + 2];
    if (quantStep > 0) {
      r = Math.round(Math.round(r / quantStep) * quantStep);
      g = Math.round(Math.round(g / quantStep) * quantStep);
      b = Math.round(Math.round(b / quantStep) * quantStep);
    }
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = 255;
  }

  // Pass 2: Crisp 1px 4-connected dark-ink silhouette outline
  if (outline) {
    const snap = new Uint8ClampedArray(out);
    const isSolid = (x, y) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return false;
      return snap[(y * width + x) * 4 + 3] > 0;
    };
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (isSolid(x, y)) continue;
        if (isSolid(x - 1, y) || isSolid(x + 1, y) || isSolid(x, y - 1) || isSolid(x, y + 1)) {
          const idx = (y * width + x) * 4;
          out[idx] = outlineColor[0];
          out[idx + 1] = outlineColor[1];
          out[idx + 2] = outlineColor[2];
          out[idx + 3] = outlineColor[3] ?? 255;
        }
      }
    }
  }

  // Pass 3: Soft ambient ground shadow behind feet (only on transparent pixels)
  if (groundShadow) {
    let maxSolidY = -1;
    let minSolidX = width;
    let maxSolidX = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (out[(y * width + x) * 4 + 3] > 0) {
          if (y > maxSolidY) maxSolidY = y;
          if (x < minSolidX) minSolidX = x;
          if (x > maxSolidX) maxSolidX = x;
        }
      }
    }
    if (maxSolidY > 0 && maxSolidX > minSolidX) {
      const cx = (minSolidX + maxSolidX) * 0.5;
      const cy = Math.min(height - 3, maxSolidY);
      const rx = Math.max(4, (maxSolidX - minSolidX) * 0.42);
      const ry = Math.max(2, Math.round(height * 0.055));
      for (
        let y = Math.max(0, Math.floor(cy - ry));
        y <= Math.min(height - 1, Math.ceil(cy + ry));
        y++
      ) {
        for (
          let x = Math.max(0, Math.floor(cx - rx));
          x <= Math.min(width - 1, Math.ceil(cx + rx));
          x++
        ) {
          const idx = (y * width + x) * 4;
          if (out[idx + 3] > 0) continue;
          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          const d2 = dx * dx + dy * dy;
          if (d2 <= 1) {
            out[idx] = 10;
            out[idx + 1] = 14;
            out[idx + 2] = 22;
            out[idx + 3] = d2 < 0.45 ? 120 : 72;
          }
        }
      }
    }
  }

  return out;
}

/**
 * Generates a complete PixoSpritz v2 sprite definition JSON for a baked sheet.
 */
export function buildBakedSpriteDefinition({
  spriteId,
  cellWidth = 96,
  cellHeight = 128,
  dirCount = 4,
  clips = [{ name: 'idle', frameCount: 4, fps: 6, loop: true }],
  worldSize = null,
  type = 'npc',
}) {
  const id = sanitizeSpriteId(spriteId);
  const dirs = getDirectionList(dirCount);
  const safeClips =
    Array.isArray(clips) && clips.length > 0
      ? clips
      : [{ name: 'idle', frameCount: 4, fps: 6, loop: true }];

  const totalCols = safeClips.reduce((sum, c) => sum + Math.max(1, Number(c.frameCount) || 1), 0);
  const totalRows = dirs.length;

  const directions = {};
  const frames = {};
  for (let r = 0; r < dirs.length; r++) {
    const dirId = dirs[r].id;
    const coords = Array.from({ length: totalCols }, (_, c) => [c * cellWidth, r * cellHeight]);
    directions[dirId] = coords;
    frames[dirId] = coords;
  }

  if (dirs.length === 4) {
    frames.SE = frames.S;
    frames.SW = frames.S;
    frames.NE = frames.N;
    frames.NW = frames.N;
  }

  const animations = {};
  let cursor = 0;
  for (const clip of safeClips) {
    const key = sanitizeSpriteId(clip.name || 'anim');
    const count = Math.max(1, Number(clip.frameCount) || 1);
    const frameIndices = Array.from({ length: count }, (_, i) => cursor + i);
    animations[key] = {
      frames: frameIndices,
      speed: Math.max(1, Number(clip.fps) || 8),
      loop:
        clip.loop !== undefined
          ? Boolean(clip.loop)
          : !/^(attack|skill|hit|death|defeat)$/i.test(key),
    };
    cursor += count;
  }

  const defaultWorldH = Math.round(Math.max(1.2, Math.min(2.0, cellHeight / 80)) * 100) / 100;
  const defaultWorldW =
    Math.round(defaultWorldH * (cellWidth / Math.max(1, cellHeight)) * 100) / 100;
  const resolvedWorldSize =
    Array.isArray(worldSize) && worldSize.length >= 2
      ? [Number(worldSize[0]) || defaultWorldW, Number(worldSize[1]) || defaultWorldH]
      : [defaultWorldW, defaultWorldH];

  return {
    type,
    src: `sprites/${id}.png`,
    sheetSize: [totalCols * cellWidth, totalRows * cellHeight],
    tileSize: [cellWidth, cellHeight],
    worldSize: resolvedWorldSize,
    defaultAnimation: Object.keys(animations)[0] || 'idle',
    billboard: true,
    anchor: [0.5, 0.92],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: {
      S: [-0.1, -0.1, 0],
      W: [-0.1, -0.1, 0],
      E: [-0.1, -0.1, 0],
      N: [-0.1, -0.1, 0],
    },
    directions,
    frames,
    animations,
  };
}

/**
 * Builds the exact copy-pasteable headless Blender CLI command matching the
 * current Sprite Baker configuration.
 */
export function buildBlenderCommand({
  blendFile = 'character.blend',
  spriteId = 'hero',
  cellWidth = 96,
  cellHeight = 128,
  dirCount = 8,
  framesPerClip = 4,
  actions = ['Idle', 'Walk', 'Attack'],
  pitchDeg = 25,
  fps = 8,
  pixelate = true,
  outline = true,
  posterizeLevels = 0,
  outDir = './baked_sprites',
} = {}) {
  const id = sanitizeSpriteId(spriteId);
  const parts = [
    'blender -b',
    JSON.stringify(blendFile),
    '--python tools/blender/pixospritz_sprite_baker.py --',
    `--name ${id}`,
    `--size ${cellWidth}x${cellHeight}`,
    `--dirs ${Number(dirCount) === 8 ? 8 : 4}`,
    `--frames ${Math.max(1, Number(framesPerClip) || 4)}`,
    `--pitch ${Number(pitchDeg) || 25}`,
    `--fps ${Math.max(1, Number(fps) || 8)}`,
  ];
  const actList = (Array.isArray(actions) ? actions : [])
    .map(s => String(s).trim())
    .filter(Boolean);
  if (actList.length > 0) parts.push(`--actions ${actList.join(',')}`);
  if (pixelate) parts.push('--pixelate');
  else parts.push('--no-pixelate');
  if (outline) parts.push('--outline');
  else parts.push('--no-outline');
  if (Number(posterizeLevels) > 1) parts.push(`--posterize ${Number(posterizeLevels)}`);
  parts.push(`--out ${JSON.stringify(outDir)}`);
  return parts.join(' ');
}

/**
 * Draws a captured source image (HTMLImageElement or HTMLCanvasElement) into a
 * cell canvas at exact cellWidth x cellHeight using nearest-neighbor sampling
 * and runs the HD-2D stylizeSpriteFrame filter.
 */
export function processCapturedFrame(sourceImage, cellWidth, cellHeight, filterOpts = {}) {
  const cellCanvas = document.createElement('canvas');
  cellCanvas.width = cellWidth;
  cellCanvas.height = cellHeight;
  const ctx = cellCanvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = !filterOpts.pixelate;
  ctx.clearRect(0, 0, cellWidth, cellHeight);

  // Preserve aspect ratio centered in the target cell
  const sw = sourceImage.naturalWidth || sourceImage.width || cellWidth;
  const sh = sourceImage.naturalHeight || sourceImage.height || cellHeight;
  const fit = Math.min(cellWidth / Math.max(1, sw), cellHeight / Math.max(1, sh));
  const dw = Math.max(1, Math.round(sw * fit));
  const dh = Math.max(1, Math.round(sh * fit));
  const dx = Math.floor((cellWidth - dw) / 2);
  const dy = Math.floor((cellHeight - dh) / 2);
  ctx.drawImage(sourceImage, 0, 0, sw, sh, dx, dy, dw, dh);

  const imgData = ctx.getImageData(0, 0, cellWidth, cellHeight);
  const styled = stylizeSpriteFrame(imgData.data, cellWidth, cellHeight, filterOpts);
  imgData.data.set(styled);
  ctx.putImageData(imgData, 0, 0);
  return cellCanvas;
}

/**
 * Captures N frames x selected clips x 4/8 directions from a live <model-viewer>
 * element, applies the HD-2D pixelation/outline filter, and stitches them into
 * a single RGBA PNG sprite sheet canvas.
 */
export async function bakeFromModelViewer(mvElement, options = {}) {
  const {
    cellWidth = 96,
    cellHeight = 128,
    dirCount = 4,
    clips = [{ name: '', frameCount: 4, fps: 8, loop: true }],
    pitchDeg = 25,
    filterOpts = {},
    onProgress = null,
  } = options;

  if (!mvElement || typeof mvElement.toDataURL !== 'function') {
    throw new Error('3D viewport is not ready for frame capture.');
  }

  const dirs = getDirectionList(dirCount);
  const activeClips =
    Array.isArray(clips) && clips.length > 0
      ? clips
      : [{ name: '', frameCount: 4, fps: 8, loop: true }];
  const totalCols = activeClips.reduce((s, c) => s + Math.max(1, Number(c.frameCount) || 1), 0);
  const totalRows = dirs.length;
  const totalSteps = totalCols * totalRows;

  const sheetCanvas = document.createElement('canvas');
  sheetCanvas.width = totalCols * cellWidth;
  sheetCanvas.height = totalRows * cellHeight;
  const sheetCtx = sheetCanvas.getContext('2d');
  sheetCtx.imageSmoothingEnabled = false;
  sheetCtx.clearRect(0, 0, sheetCanvas.width, sheetCanvas.height);

  const prevOrbit = mvElement.cameraOrbit;
  const prevAnim = mvElement.animationName;
  const prevPaused = mvElement.paused;

  const polarDeg = Math.max(10, Math.min(89, 90 - Number(pitchDeg || 25)));
  const waitFrame = () =>
    new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  let step = 0;
  try {
    mvElement.pause?.();
    for (let r = 0; r < dirs.length; r++) {
      const dir = dirs[r];
      mvElement.cameraOrbit = `${dir.angleDeg}deg ${polarDeg}deg auto`;
      mvElement.jumpCameraToGoal?.();

      let col = 0;
      for (const clip of activeClips) {
        const count = Math.max(1, Number(clip.frameCount) || 1);
        if (clip.name) {
          mvElement.animationName = clip.name;
          await waitFrame();
        }
        const dur =
          typeof mvElement.duration === 'number' &&
          Number.isFinite(mvElement.duration) &&
          mvElement.duration > 0
            ? mvElement.duration
            : 1.0;

        for (let k = 0; k < count; k++) {
          if (clip.name) {
            const t = count > 1 ? (k / count) * dur : 0;
            mvElement.currentTime = t;
          }
          await waitFrame();
          const dataUrl = mvElement.toDataURL('image/png');
          const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('Failed to decode captured 3D frame'));
            el.src = dataUrl;
          });
          const cell = processCapturedFrame(img, cellWidth, cellHeight, filterOpts);
          sheetCtx.drawImage(cell, col * cellWidth, r * cellHeight);
          col += 1;
          step += 1;
          onProgress?.({ step, total: totalSteps, dir: dir.id, clip: clip.name || 'pose' });
        }
      }
    }
  } finally {
    if (prevOrbit) mvElement.cameraOrbit = prevOrbit;
    if (prevAnim) mvElement.animationName = prevAnim;
    if (!prevPaused) mvElement.play?.();
  }

  return sheetCanvas;
}
