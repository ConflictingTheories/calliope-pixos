/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { resolveLayerZOrder } from 'pixospritz-specs';
import {
  compositeLayersToCanvas,
  parseTintColor,
} from 'pixospritz-core/engine/core/scene/sprite/SpriteLayerStack.js';

const HORIZONTAL_MIRROR = {
  SW: 'SE',
  SE: 'SW',
  NW: 'NE',
  NE: 'NW',
  W: 'E',
  E: 'W',
};

const CARDINAL_FALLBACK = {
  SE: 'S',
  SW: 'S',
  NE: 'N',
  NW: 'N',
};

/**
 * Resolves a character's `sprite` field against loaded `spriteDefs`.
 * Handles full paths (`sprites/kael.json`), leading slashes, and bare IDs (`kael`).
 * @param {string|null|undefined} spriteRef
 * @param {Record<string, any>} spriteDefs
 * @returns {{ path: string, def: Record<string, any> } | null}
 */
export function resolveBaseSpriteEntry(spriteRef, spriteDefs = {}) {
  if (!spriteRef || !spriteDefs) return null;
  const clean = String(spriteRef).trim().replace(/^\/+/, '');
  if (!clean) return null;

  if (spriteDefs[clean]) return { path: clean, def: spriteDefs[clean] };

  const withPrefix = clean.startsWith('sprites/') ? clean : `sprites/${clean}`;
  const withExt = withPrefix.endsWith('.json') ? withPrefix : `${withPrefix}.json`;
  if (spriteDefs[withExt]) return { path: withExt, def: spriteDefs[withExt] };

  const lowerTarget = withExt.toLowerCase();
  const bareStem = clean
    .replace(/^sprites\//i, '')
    .replace(/\.json$/i, '')
    .toLowerCase();
  for (const [path, def] of Object.entries(spriteDefs)) {
    const lowerPath = path.toLowerCase();
    if (lowerPath === lowerTarget) return { path, def };
    const stem = lowerPath.replace(/^sprites\//, '').replace(/\.json$/, '');
    if (stem === bareStem) return { path, def };
  }
  return null;
}

/**
 * Resolves directional frame list and horizontal mirror flag matching
 * `packages/core-js/src/engine/core/scene/sprite/SpriteAnimation.js`.
 * @param {Record<string, any>|null} dirMap
 * @param {string} dir
 * @param {boolean} [mirrorDiagonals=false]
 * @returns {{ frames: Array<any>, mirrorX: boolean } | null}
 */
function resolveDirectionalSheet(dirMap, dir, mirrorDiagonals = false) {
  if (!dirMap || typeof dirMap !== 'object') return null;
  let frames = dirMap[dir];
  let mirrorX = false;

  if (!frames) {
    const mirrorDir = HORIZONTAL_MIRROR[dir];
    if (mirrorDir && dirMap[mirrorDir]) {
      frames = dirMap[mirrorDir];
      mirrorX = true;
    } else if (mirrorDiagonals && dir === 'S' && dirMap.SE) {
      frames = dirMap.SE;
    } else if (mirrorDiagonals && dir === 'N' && dirMap.NE) {
      frames = dirMap.NE;
    }
  }

  if (!frames) {
    const cardinal = CARDINAL_FALLBACK[dir];
    if (cardinal && dirMap[cardinal]) {
      frames = dirMap[cardinal];
    } else {
      const firstKey = Object.keys(dirMap)[0];
      frames = dirMap.SE || dirMap.S || dirMap.N || (firstKey ? dirMap[firstKey] : null);
    }
  }

  return Array.isArray(frames) && frames.length > 0 ? { frames, mirrorX } : null;
}

/**
 * Resolves the exact source rectangle `{ sx, sy, sw, sh, mirrorX, frameCount }`
 * for a sprite definition at `(dir, animName, frameStep)`, matching in-game
 * `SpriteAnimation.js` + `spriteDraw.js`.
 * @param {Record<string, any>|null} spriteDef
 * @param {string} dir
 * @param {string} animName
 * @param {number} frameStep
 * @param {{ width?: number, height?: number }|null} [imgSize]
 * @returns {{ sx: number, sy: number, sw: number, sh: number, mirrorX: boolean, frameCount: number }}
 */
export function resolvePreviewSpriteFrame(
  spriteDef,
  dir = 'S',
  animName = 'idle',
  frameStep = 0,
  imgSize = null
) {
  const mirrorFlag = Boolean(spriteDef?.mirrorDiagonals);
  const anim =
    spriteDef?.animations?.[animName] ||
    spriteDef?.animations?.[spriteDef?.defaultAnimation || 'idle'] ||
    null;

  let frames = [[0, 0]];
  let mirrorX = false;

  if (anim && anim.frames) {
    if (Array.isArray(anim.frames)) {
      const base = resolveDirectionalSheet(spriteDef?.frames, dir, mirrorFlag) ||
        resolveDirectionalSheet(spriteDef?.directions, dir, mirrorFlag) || {
          frames: [[0, 0]],
          mirrorX: false,
        };
      const mapped = anim.frames
        .map(idx => (Array.isArray(idx) ? idx : base.frames[idx % Math.max(1, base.frames.length)]))
        .filter(Boolean);
      frames = mapped.length > 0 ? mapped : base.frames;
      mirrorX = base.mirrorX;
    } else {
      const resolved = resolveDirectionalSheet(anim.frames, dir, mirrorFlag);
      if (resolved) {
        frames = resolved.frames;
        mirrorX = resolved.mirrorX;
      }
    }
  } else {
    const defaultSheet = resolveDirectionalSheet(spriteDef?.frames, dir, mirrorFlag) ||
      resolveDirectionalSheet(spriteDef?.directions, dir, mirrorFlag) || {
        frames: [[0, 0]],
        mirrorX: false,
      };
    frames = defaultSheet.frames;
    mirrorX = defaultSheet.mirrorX;
  }

  const count = Math.max(1, frames.length);
  const coord = frames[Math.abs(Math.trunc(frameStep || 0)) % count] || [0, 0];
  let sx = Number(coord[0]) || 0;
  let sy = Number(coord[1]) || 0;
  let sw = Number(spriteDef?.tileSize?.[0]) || 96;
  let sh = Number(spriteDef?.tileSize?.[1]) || 128;

  // Scale source coordinates cleanly if actual PNG dimensions differ from declared sheetSize
  const sheetW = Number(spriteDef?.sheetSize?.[0]) || 0;
  const sheetH = Number(spriteDef?.sheetSize?.[1]) || 0;
  const natW = Number(imgSize?.width) || 0;
  const natH = Number(imgSize?.height) || 0;
  if (sheetW > 0 && sheetH > 0 && natW > 0 && natH > 0 && (natW !== sheetW || natH !== sheetH)) {
    const scaleX = natW / sheetW;
    const scaleY = natH / sheetH;
    sx = Math.round(sx * scaleX);
    sy = Math.round(sy * scaleY);
    sw = Math.max(1, Math.round(sw * scaleX));
    sh = Math.max(1, Math.round(sh * scaleY));
  }

  return { sx, sy, sw, sh, mirrorX, frameCount: count };
}

/**
 * Builds the ordered draw list for the Character Builder preview.
 * In `fixed` customization mode, renders ONLY the character's base sprite (matching
 * in-game fixed-art sprites) and ignores stale overlay layers.
 * @param {{
 *   charData: Record<string, any>,
 *   baseSpriteDef: Record<string, any>|null,
 *   spriteDefs: Record<string, any>,
 *   resolvedVisual: { layers: Array<any>, tint: string|null },
 *   customizationMode: string,
 *   dir: string,
 * }} opts
 * @returns {Array<Record<string, any>>}
 */
export function buildPreviewDrawList({
  charData,
  baseSpriteDef,
  spriteDefs = {},
  resolvedVisual = { layers: [], tint: null },
  customizationMode = 'fixed',
  dir = 'S',
}) {
  const drawEntries = [];
  const isFixedArt = customizationMode === 'fixed';
  const activeLayers = isFixedArt ? [] : resolvedVisual.layers || [];
  const hasExplicitBody = activeLayers.some(l => l.slot === 'body' && l.visible !== false && l.src);

  if (!hasExplicitBody && baseSpriteDef?.src) {
    drawEntries.push({
      slot: 'body',
      src: baseSpriteDef.src,
      spriteDef: baseSpriteDef,
      tint: charData?.appearance?.skinTint || '#ffffff',
      opacity: 1,
      blend: 'normal',
      z: resolveLayerZOrder('body', dir, 0),
    });
  }

  for (const layer of activeLayers) {
    if (!layer || layer.visible === false || !layer.src) continue;
    const matchedDef = layer.spriteConfig ? spriteDefs[layer.spriteConfig] : null;
    const resolvedDef =
      matchedDef || Object.values(spriteDefs).find(d => d && d.src === layer.src) || baseSpriteDef;
    drawEntries.push({
      ...layer,
      spriteDef: resolvedDef,
      z: resolveLayerZOrder(layer, dir, layer.zIndex),
    });
  }

  drawEntries.sort((a, b) => a.z - b.z);
  return drawEntries;
}

/**
 * Flips a canvas or cropped image horizontally onto a scratch canvas when `mirrorX` is true.
 * @param {HTMLImageElement|HTMLCanvasElement} img
 * @param {number} sx
 * @param {number} sy
 * @param {number} sw
 * @param {number} sh
 * @returns {HTMLCanvasElement}
 */
function createMirroredSlice(img, sx, sy, sw, sh) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, sw);
  c.height = Math.max(1, sh);
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  }
  return c;
}

/**
 * Renders the composed character preview onto a DPR-crisp 2D canvas with
 * `worldSize` aspect ratio, grounded contact shadow at `anchor`, horizontal
 * mirroring, additive emissive map, and status tint.
 * @param {HTMLCanvasElement} canvas
 * @param {{
 *   loadedLayers: Array<Record<string, any>>,
 *   emissiveLayer?: Record<string, any>|null,
 *   baseSpriteDef?: Record<string, any>|null,
 *   statusTint?: string|null,
 *   zoom?: number,
 *   showShadow?: boolean,
 *   stageWidth?: number,
 *   stageHeight?: number,
 * }} opts
 */
export function renderCharacterPreviewToCanvas(
  canvas,
  {
    loadedLayers = [],
    emissiveLayer = null,
    baseSpriteDef = null,
    statusTint = null,
    zoom = 1,
    showShadow = true,
    stageWidth = 240,
    stageHeight = 240,
  }
) {
  if (!canvas) return;
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const logicalW = Math.max(120, Math.round(stageWidth));
  const logicalH = Math.max(120, Math.round(stageHeight));
  const backingW = Math.round(logicalW * dpr);
  const backingH = Math.round(logicalH * dpr);

  if (canvas.width !== backingW || canvas.height !== backingH) {
    canvas.width = backingW;
    canvas.height = backingH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, logicalW, logicalH);

  const cellW = Number(baseSpriteDef?.tileSize?.[0]) || 96;
  const cellH = Number(baseSpriteDef?.tileSize?.[1]) || 128;

  // Match in-game worldSize aspect ratio when defined
  const worldW =
    Array.isArray(baseSpriteDef?.worldSize) && Number(baseSpriteDef.worldSize[0]) > 0
      ? Number(baseSpriteDef.worldSize[0])
      : cellW;
  const worldH =
    Array.isArray(baseSpriteDef?.worldSize) && Number(baseSpriteDef.worldSize[1]) > 0
      ? Number(baseSpriteDef.worldSize[1])
      : cellH;
  const aspect = worldW / Math.max(0.01, worldH);

  const baseMaxH = logicalH * 0.78 * Math.max(0.6, Math.min(2.2, zoom));
  const baseMaxW = logicalW * 0.82 * Math.max(0.6, Math.min(2.2, zoom));
  let drawH = baseMaxH;
  let drawW = drawH * aspect;
  if (drawW > baseMaxW) {
    drawW = baseMaxW;
    drawH = drawW / aspect;
  }

  const anchorX =
    Array.isArray(baseSpriteDef?.anchor) && Number.isFinite(Number(baseSpriteDef.anchor[0]))
      ? Number(baseSpriteDef.anchor[0])
      : 0.5;
  const anchorY =
    Array.isArray(baseSpriteDef?.anchor) && Number.isFinite(Number(baseSpriteDef.anchor[1]))
      ? Number(baseSpriteDef.anchor[1])
      : 0.92;

  const groundY = logicalH * 0.88;
  const drawX = Math.round(logicalW * 0.5 - drawW * anchorX);
  const drawY = Math.round(groundY - drawH * anchorY);

  // Subtle grounded contact shadow matching in-game 2.5HD presentation
  if (showShadow && loadedLayers.length > 0) {
    ctx.save();
    const shadowRx = Math.max(18, drawW * 0.3);
    const shadowRy = Math.max(6, drawW * 0.1);
    const grad = ctx.createRadialGradient(
      logicalW * 0.5,
      groundY,
      2,
      logicalW * 0.5,
      groundY,
      shadowRx
    );
    grad.addColorStop(0, 'rgba(6, 10, 22, 0.48)');
    grad.addColorStop(0.65, 'rgba(6, 10, 22, 0.22)');
    grad.addColorStop(1, 'rgba(6, 10, 22, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(logicalW * 0.5, groundY, shadowRx, shadowRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (loadedLayers.length === 0) {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.fillRect(logicalW * 0.25, logicalH * 0.2, logicalW * 0.5, logicalH * 0.56);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No sprite assigned', logicalW * 0.5, logicalH * 0.5);
    return;
  }

  // Normalize mirrored layers before passing to core-js compositeLayersToCanvas
  const normalizedLayers = loadedLayers.map(layer => {
    if (!layer.mirrorX) return layer;
    const flipped = createMirroredSlice(layer.image, layer.sx, layer.sy, layer.sw, layer.sh);
    return {
      ...layer,
      image: flipped,
      sx: 0,
      sy: 0,
      sw: flipped.width,
      sh: flipped.height,
    };
  });

  const composed = compositeLayersToCanvas(normalizedLayers, cellW, cellH);

  // Optional additive emissive map (e.g., glowing lanterns, eyes)
  if (emissiveLayer?.image) {
    const cctx = composed.getContext('2d');
    if (cctx) {
      cctx.save();
      cctx.imageSmoothingEnabled = false;
      cctx.globalCompositeOperation = 'lighter';
      cctx.globalAlpha = Math.min(1, Number(emissiveLayer.opacity ?? 0.85));
      if (emissiveLayer.mirrorX) {
        const flippedEm = createMirroredSlice(
          emissiveLayer.image,
          emissiveLayer.sx,
          emissiveLayer.sy,
          emissiveLayer.sw,
          emissiveLayer.sh
        );
        cctx.drawImage(flippedEm, 0, 0, cellW, cellH);
      } else {
        cctx.drawImage(
          emissiveLayer.image,
          emissiveLayer.sx,
          emissiveLayer.sy,
          emissiveLayer.sw,
          emissiveLayer.sh,
          0,
          0,
          cellW,
          cellH
        );
      }
      cctx.restore();
    }
  }

  // Optional status effect tint (e.g. poison, freeze)
  if (statusTint) {
    const [r, g, b] = parseTintColor(statusTint, 1);
    const cctx = composed.getContext('2d');
    if (cctx) {
      cctx.save();
      cctx.globalCompositeOperation = 'source-atop';
      cctx.fillStyle = `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
      cctx.globalAlpha = 0.28;
      cctx.fillRect(0, 0, cellW, cellH);
      cctx.restore();
    }
  }

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(composed, 0, 0, cellW, cellH, drawX, drawY, Math.round(drawW), Math.round(drawH));
}
