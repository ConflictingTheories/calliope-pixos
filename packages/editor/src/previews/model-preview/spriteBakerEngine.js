/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – 3D-to-2.5HD Sprite Baker Engine
 * ---------------------------------------------------------------
 * Pure browser-side (WebGL2 + Canvas 2D) baking utilities that
 * bring the Blender `RPG Maker Character-Pixeled.blend` workflow
 * directly into the PixoSpritz Editor IDE:
 *  - 4-way and 8-way turntable direction conventions
 *  - Canonical RPG action linker (maps GLB/Blender clip names like
 *    `sprint`, `attack-melee-right`, `die` to PixoSpritz actions)
 *  - Crisp pixelation, alpha thresholding, cel/palette quantization,
 *    1px dark hue-shifted outlines, and ambient ground shadows
 *  - PixoSpritz v2 sprite JSON + PixoScript declaration generator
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
  { label: '64×96 Compact 2.5HD', w: 64, h: 96 },
  { label: '96×128 2.5HD', w: 96, h: 128 },
  { label: '128×128 Hi-Res', w: 128, h: 128 },
  { label: '128×160 Boss HD', w: 128, h: 160 },
  { label: '256×256 Ultra', w: 256, h: 256 },
];

/**
 * Ordered rules mapping common 3D animation clip names (Kenney, Mixamo,
 * Blender, RPG Maker) to canonical PixoSpritz gameplay action keys.
 */
const CANONICAL_ACTION_RULES = [
  { action: 'idle', pattern: /^(idle|stand|wait|breath|rest)(?:[_-].*)?$/i, loop: true },
  { action: 'walk', pattern: /^(walk|move|step|stroll)(?:[_-].*)?$/i, loop: true },
  { action: 'run', pattern: /^(run|sprint|dash|jog)(?:[_-].*)?$/i, loop: true },
  {
    action: 'attack',
    pattern: /^(attack|slash|swing|strike|melee|punch|kick)(?:[_-].*)?$/i,
    loop: false,
  },
  {
    action: 'skill',
    pattern: /^(skill|cast|magic|shoot|interact|holding[_-].*shoot)(?:[_-].*)?$/i,
    loop: false,
  },
  { action: 'jump', pattern: /^(jump|hop|leap)(?:[_-].*)?$/i, loop: false },
  { action: 'hit', pattern: /^(hit|hurt|damage|stagger|crouch)(?:[_-].*)?$/i, loop: false },
  { action: 'die', pattern: /^(die|death|defeat|ko|fall)(?:[_-].*)?$/i, loop: false },
  {
    action: 'victory',
    pattern: /^(victory|win|cheer|celebrate|emote[_-]yes)(?:[_-].*)?$/i,
    loop: true,
  },
];

const CORE_RPG_ACTION_ORDER = ['idle', 'walk', 'run', 'attack', 'skill', 'jump', 'die'];

/**
 * Gets direction list.
 * @param {number} [dirCount] - Dir count.
 * @returns {*}
 */
export function getDirectionList(dirCount = 4) {
  return Number(dirCount) === 8 ? DIRECTIONS_8 : DIRECTIONS_4;
}

/**
 * Sanitizes sprite ID.
 * @param {string} raw - Raw.
 * @returns {string}
 */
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
 * Resolves a raw 3D animation clip name (e.g. "attack-melee-right", "sprint")
 * to its canonical PixoSpritz action key (e.g. "attack", "run") or null.
 * @param {string} clipName - Clip name.
 * @returns {Object|null}
 */
export function mapClipToCanonicalAction(clipName) {
  const clean = String(clipName || '').trim();
  if (!clean) return null;
  for (const rule of CANONICAL_ACTION_RULES) {
    if (rule.pattern.test(clean)) {
      return { action: rule.action, defaultLoop: rule.loop };
    }
  }
  return null;
}

/**
 * Given a list of animation clip names from a 3D model (e.g. 32 Kenney clips),
 * picks the best core RPG animation subset (`idle`, `walk`, `run`, `attack`,
 * `jump`, `die`) so creators don't accidentally bake 32 redundant clips or
 * a T-pose `'static'` clip.
 * @param {Array} [clipNames] - Clip names.
 * @param {number} [maxClips] - Max clips.
 * @returns {Array<any>}
 */
export function selectCoreRpgClips(clipNames = [], maxClips = 6) {
  const list = Array.isArray(clipNames) ? clipNames.filter(Boolean) : [];
  if (list.length === 0) return [];
  if (list.length <= maxClips && !list.some(c => /^static$/i.test(c))) {
    return list;
  }

  const chosen = [];
  const used = new Set();
  for (const targetAction of CORE_RPG_ACTION_ORDER) {
    if (chosen.length >= maxClips) break;
    // Prefer exact match first, then right-handed/primary variant, then first pattern match
    const match =
      list.find(c => c.toLowerCase() === targetAction && !used.has(c)) ||
      list.find(
        c =>
          !used.has(c) && mapClipToCanonicalAction(c)?.action === targetAction && /right/i.test(c)
      ) ||
      list.find(c => !used.has(c) && mapClipToCanonicalAction(c)?.action === targetAction);
    if (match) {
      chosen.push(match);
      used.add(match);
    }
  }

  if (chosen.length === 0) {
    return list.filter(c => !/^static$/i.test(c)).slice(0, maxClips);
  }
  return chosen;
}

/**
 * Applies 2.5HD pixel-art post-processing to a single RGBA frame buffer:
 *  - Crisp alpha cutout (eliminates fuzzy AA halos)
 *  - Optional cel-shade / posterize color quantization
 *  - Optional 1px dark hue-shifted silhouette outline
 *  - Optional ambient ground shadow ellipse
 *
 * Pure function operating on Uint8ClampedArray / Uint8Array (testable in Node).
 * @param {[number, number, number, number]} rgba - RGBA.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {Object} [opts] - Opts.
 * @returns {Uint8ClampedArray}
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
 * Builds rig profile.
 * @param {{ cellWidth?: number, cellHeight?: number, dirCount?: number, actions?: Array, [key: string]: any }} [options] - Options object.
 * @returns {Record<string, any>}
 */
export function buildRigProfile({
  cellWidth = 96,
  cellHeight = 128,
  dirCount = 8,
  actions = [],
  framesPerClip = 4,
  cameraPitch = 25,
  boundsRef = null,
} = {}) {
  const dirs = Number(dirCount) === 8 ? 8 : 4;
  return {
    id: `rig_${cellWidth}x${cellHeight}_${dirs}dir`,
    cellSize: [cellWidth, cellHeight],
    directions: dirs,
    actions: Array.isArray(actions) && actions.length > 0 ? actions : ['idle'],
    framesPerClip: Math.max(1, Number(framesPerClip) || 4),
    anchor: [0.5, 0.92],
    cameraPitch: Number(cameraPitch) || 25,
    ...(boundsRef ? { boundsRef } : {}),
  };
}

/**
 * Generates a complete PixoSpritz v2 sprite definition JSON for a baked sheet,
 * automatically linking discovered 3D clips into canonical PixoSpritz actions
 * (`idle`, `walk`, `run`, `attack`, `skill`, `jump`, `hit`, `die`).
 * @param {{ spriteId: string, cellWidth?: number, cellHeight?: number, dirCount?: number, [key: string]: any }} options - Options object.
 * @returns {Record<string, any>}
 */
export function buildBakedSpriteDefinition({
  spriteId,
  cellWidth = 96,
  cellHeight = 128,
  dirCount = 4,
  clips = [{ name: 'idle', frameCount: 4, fps: 6, loop: true }],
  worldSize = null,
  type = 'npc',
  sourceModel = null,
  rigProfile = null,
  layerSlot = null,
  layers = null,
  srcPath = null,
  cameraPitch = 25,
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
  const actions = {};
  let cursor = 0;
  for (const clip of safeClips) {
    const rawName = clip.name || 'anim';
    const key = sanitizeSpriteId(rawName);
    const count = Math.max(1, Number(clip.frameCount) || 1);
    const frameIndices = Array.from({ length: count }, (_, i) => cursor + i);
    const canonical = mapClipToCanonicalAction(rawName);
    const loop =
      clip.loop !== undefined
        ? Boolean(clip.loop)
        : canonical
          ? canonical.defaultLoop
          : !/^(attack|skill|hit|death|defeat|die|jump)/i.test(key);
    const entry = {
      frames: frameIndices,
      speed: Math.max(1, Number(clip.fps) || 8),
      loop,
    };
    animations[key] = entry;

    if (canonical && !actions[canonical.action]) {
      actions[canonical.action] = key;
      // Also expose canonical alias directly in animations so scripts/engine can call
      // `pixos.play_sprite_anim(id, "attack")` or `"run"` regardless of raw 3D clip name.
      if (!animations[canonical.action]) {
        animations[canonical.action] = { ...entry, aliasOf: key };
      }
    }
    cursor += count;
  }

  const defaultWorldH = Math.round(Math.max(1.2, Math.min(2.0, cellHeight / 80)) * 100) / 100;
  const defaultWorldW =
    Math.round(defaultWorldH * (cellWidth / Math.max(1, cellHeight)) * 100) / 100;
  const resolvedWorldSize =
    Array.isArray(worldSize) && worldSize.length >= 2
      ? [Number(worldSize[0]) || defaultWorldW, Number(worldSize[1]) || defaultWorldH]
      : [defaultWorldW, defaultWorldH];

  const defaultAnimation = animations.idle ? 'idle' : Object.keys(animations)[0] || 'idle';
  const resolvedRigProfile =
    rigProfile ||
    buildRigProfile({
      cellWidth,
      cellHeight,
      dirCount,
      actions: Object.keys(actions).length > 0 ? Object.keys(actions) : Object.keys(animations),
      framesPerClip: safeClips[0]?.frameCount || 4,
      cameraPitch,
    });

  return {
    type,
    src: srcPath || `sprites/${id}.png`,
    sheetSize: [totalCols * cellWidth, totalRows * cellHeight],
    tileSize: [cellWidth, cellHeight],
    worldSize: resolvedWorldSize,
    defaultAnimation,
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
    rigProfile: resolvedRigProfile,
    ...(layerSlot ? { layerSlot } : {}),
    ...(Array.isArray(layers) && layers.length > 0 ? { layers } : {}),
    ...(Object.keys(actions).length > 0 ? { actions } : {}),
    ...(sourceModel ? { sourceModel } : {}),
  };
}

/**
 * Generates a PixoScript declaration file (`scripts/sprites/<id>.pxs`) that
 * registers the baked sprite's linked action animations so gameplay scripts
 * and cutscenes can trigger canonical actions cleanly.
 * @param {string} spriteId - Sprite ID.
 * @param {*} spriteJson - Sprite JSON.
 * @returns {string}
 */
export function buildSpritePixoscriptDeclaration(spriteId, spriteJson) {
  const id = sanitizeSpriteId(spriteId);
  const actions = spriteJson?.actions || {};
  const animKeys = Object.keys(spriteJson?.animations || {});
  const defaultAnim = spriteJson?.defaultAnimation || animKeys[0] || 'idle';

  const actionEntries = Object.entries(actions)
    .map(([act, clip]) => `  ${act} = "${clip}"`)
    .join(',\n');

  return [
    `-- Auto-generated PixoScript sprite declaration for "${id}"`,
    `-- Linked from 3D Sprite Baker (${animKeys.length} animations)`,
    `SPRITE_DECLARATIONS = SPRITE_DECLARATIONS or {}`,
    `SPRITE_DECLARATIONS["${id}"] = {`,
    `  id = "${id}",`,
    `  config = "sprites/${id}.json",`,
    `  texture = "textures/sprites/${id}.png",`,
    `  defaultAnimation = "${defaultAnim}",`,
    `  actions = {`,
    actionEntries || `  idle = "${defaultAnim}"`,
    `  }`,
    `}`,
    ``,
    `function play_${id}_action(actionName)`,
    `  local decl = SPRITE_DECLARATIONS["${id}"]`,
    `  local anim = (decl and decl.actions and decl.actions[actionName]) or actionName or "${defaultAnim}"`,
    `  if pixos and pixos.play_sprite_anim then`,
    `    pixos.play_sprite_anim("${id}", anim)`,
    `  end`,
    `  return anim`,
    `end`,
    ``,
  ].join('\n');
}

/**
 * Builds the exact copy-pasteable headless Blender CLI command matching the
 * current Sprite Baker configuration.
 * @param {{ blendFile?: string, spriteId?: string, cellWidth?: number, cellHeight?: number, [key: string]: any }} [options] - Options object.
 * @returns {string}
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
  layers = null,
  lockBounds = false,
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
  if (Array.isArray(layers) && layers.length > 0) {
    const layerSpec = layers
      .filter(l => l && l.name)
      .map(l => `${l.name}:${l.slot || 'outfit'}`)
      .join(',');
    if (layerSpec) parts.push(`--layers ${JSON.stringify(layerSpec)}`);
  }
  if (lockBounds || (Array.isArray(layers) && layers.length > 0)) {
    parts.push('--lock-bounds');
  }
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
 * and runs the 2.5HD stylizeSpriteFrame filter.
 * @param {*} sourceImage - Source image.
 * @param {number} cellWidth - Cell width.
 * @param {number} cellHeight - Cell height.
 * @param {Object} [filterOpts] - Filter opts.
 * @returns {*}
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
 * Captures N frames x selected clips x 4/8 directions directly from our
 * offline WebGL2 `createGltfWebGLViewer` instance with transparent alpha,
 * applies the 2.5HD pixelation/outline filter, and stitches them into a
 * single RGBA PNG sprite sheet canvas.
 * @param {*} viewer - Viewer.
 * @param {Object} [options] - Options.
 * @returns {Promise<*>}
 */
export async function bakeFromGltfViewer(viewer, options = {}) {
  const {
    cellWidth = 96,
    cellHeight = 128,
    dirCount = 4,
    clips = [{ name: '', frameCount: 4, fps: 8, loop: true }],
    pitchDeg = 25,
    filterOpts = {},
    onlyNodeIndices = null,
    onlyAttachmentId = null,
    hideBase = false,
    onProgress = null,
  } = options;

  if (!viewer || !viewer.canvas || typeof viewer.renderFrame !== 'function') {
    throw new Error('Offline WebGL2 3D viewport is not ready for frame capture.');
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

  const prevOrbit = viewer.getOrbit();
  const prevWidth = viewer.canvas.width;
  const prevHeight = viewer.canvas.height;

  // Render at 2x supersampled aspect-matched resolution for crisp downsampling
  const renderScale = filterOpts.pixelate ? 2 : 3;
  viewer.canvas.width = Math.min(1024, Math.max(128, cellWidth * renderScale));
  viewer.canvas.height = Math.min(1024, Math.max(128, cellHeight * renderScale));

  const yieldFrame = () => new Promise(resolve => setTimeout(resolve, 0));

  let step = 0;
  try {
    for (let r = 0; r < dirs.length; r++) {
      const dir = dirs[r];
      viewer.setOrbit(dir.angleDeg, Number(pitchDeg ?? 25), prevOrbit.distanceScale);

      let col = 0;
      for (const clip of activeClips) {
        const count = Math.max(1, Number(clip.frameCount) || 1);
        viewer.setClip(clip.name || '');
        const dur = viewer.getDuration(clip.name) || 1.0;

        for (let k = 0; k < count; k++) {
          const t = clip.name && count > 1 ? (k / count) * dur : 0;
          viewer.setTime(t);
          viewer.renderFrame({
            transparent: true,
            onlyNodeIndices,
            onlyAttachmentId,
            hideBase,
          });

          const cell = processCapturedFrame(viewer.canvas, cellWidth, cellHeight, filterOpts);
          sheetCtx.drawImage(cell, col * cellWidth, r * cellHeight);
          col += 1;
          step += 1;
          onProgress?.({ step, total: totalSteps, dir: dir.id, clip: clip.name || 'pose' });
          if (step % 4 === 0) await yieldFrame();
        }
      }
    }
  } finally {
    viewer.canvas.width = prevWidth;
    viewer.canvas.height = prevHeight;
    viewer.setOrbit(prevOrbit.yawDeg, prevOrbit.pitchDeg, prevOrbit.distanceScale);
    viewer.renderFrame({ transparent: false });
  }

  return sheetCanvas;
}

/**
 * Bakes a set of modular interchangeable sprite layers from a single 3D rig +
 * attached 3D equipment/hair/outfit models while locking camera bounds so every
 * layer sheet aligns pixel-for-pixel.
 * @param {*} viewer - Viewer.
 * @param {Object} [options] - Options.
 * @returns {Promise<{ rigProfile: any, layers: Array<any> }>}
 */
export async function bakeModularLayerSet(viewer, options = {}) {
  const {
    baseId = 'hero',
    cellWidth = 96,
    cellHeight = 128,
    dirCount = 8,
    clips = [{ name: 'idle', frameCount: 4, fps: 8, loop: true }],
    pitchDeg = 25,
    filterOpts = {},
    layerDescriptors = [],
    sourceModel = null,
    onProgress = null,
  } = options;

  if (!viewer || typeof viewer.getBounds !== 'function') {
    throw new Error('Viewer does not support modular bounds locking.');
  }

  const combinedBounds = viewer.getBounds();
  viewer.lockBounds(combinedBounds);

  const rigProfile = buildRigProfile({
    cellWidth,
    cellHeight,
    dirCount,
    actions: clips.map(c => c.name || 'idle'),
    framesPerClip: clips[0]?.frameCount || 4,
    cameraPitch: pitchDeg,
    boundsRef: combinedBounds,
  });

  const bakedLayers = [];
  const totalLayers = Math.max(1, layerDescriptors.length);

  try {
    for (let idx = 0; idx < layerDescriptors.length; idx++) {
      const desc = layerDescriptors[idx];
      const slot = desc.slot || 'body';
      const id = sanitizeSpriteId(desc.id || `${baseId}_${slot}`);
      const isBody = slot === 'body';

      const canvas = await bakeFromGltfViewer(viewer, {
        cellWidth,
        cellHeight,
        dirCount,
        clips,
        pitchDeg,
        onlyNodeIndices: desc.kind === 'nodes' ? new Set(desc.nodeIndices || []) : null,
        onlyAttachmentId: desc.kind === 'attachment' ? desc.attachmentId : null,
        hideBase: desc.kind === 'attachment',
        filterOpts: {
          ...filterOpts,
          groundShadow: isBody ? Boolean(filterOpts.groundShadow) : false,
        },
        onProgress: info => {
          onProgress?.({
            ...info,
            layerIndex: idx + 1,
            layerTotal: totalLayers,
            layerSlot: slot,
            layerId: id,
          });
        },
      });

      const srcPath = isBody ? `sprites/${id}.png` : `sprites/overlays/${slot}/${id}.png`;
      const spriteJson = buildBakedSpriteDefinition({
        spriteId: id,
        cellWidth,
        cellHeight,
        dirCount,
        clips,
        type: isBody ? 'npc' : 'sprite',
        sourceModel,
        rigProfile,
        layerSlot: slot,
        srcPath,
        cameraPitch: pitchDeg,
      });

      bakedLayers.push({
        id,
        slot,
        isBody,
        canvas,
        spriteJson,
        rigProfile,
      });
    }
  } finally {
    viewer.lockBounds(null);
    viewer.renderFrame({ transparent: false });
  }

  return { rigProfile, layers: bakedLayers };
}
