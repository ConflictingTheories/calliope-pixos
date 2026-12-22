/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { drawAspectFrame } from 'pixospritz-core/engine/core/render/FrameCapture.js';
import { resolvePreviewSpriteFrame } from '../character-builder/characterPreviewRenderer.js';

/**
 * Compute CSS visual filter & overlay metadata from live post-processing state
 * so `@bloom`, `@focal`, `@atmosphere`, and `@effect` visibly render in both
 * live 2.5HD diorama mode and illustration backdrop mode.
 * @param {Record<string, any>|null} atmosphere
 * @param {Record<string, any>|null} postProcessing
 * @returns {{ filter: string }|undefined}
 */
export function buildStagePostFxStyle(atmosphere, postProcessing) {
  const filters = [];
  const effects = postProcessing?.effects || {};
  if (postProcessing?.bloom?.enabled) {
    const intensity = Math.min(1.5, Number(postProcessing.bloom.intensity ?? 0.8));
    filters.push(`brightness(${(1 + intensity * 0.14).toFixed(2)})`);
    filters.push(`contrast(${(1 + intensity * 0.08).toFixed(2)})`);
    filters.push(`saturate(${(1 + intensity * 0.12).toFixed(2)})`);
  }
  if (effects.sepia) filters.push(`sepia(${Number(effects.sepia.intensity ?? 0.75)})`);
  if (effects.noir || effects.grayscale) {
    filters.push(`grayscale(${Number((effects.noir || effects.grayscale).intensity ?? 0.9)})`);
  }
  if (effects.blur) {
    filters.push(`blur(${Number(effects.blur.radius ?? effects.blur.amount ?? 2.5)}px)`);
  }
  if (atmosphere?.preset === 'dusk' || atmosphere?.preset === 'sunset') {
    filters.push('sepia(0.16) saturate(1.15)');
  } else if (atmosphere?.preset === 'night' || atmosphere?.preset === 'void') {
    filters.push('brightness(0.84) contrast(1.08)');
  } else if (atmosphere?.preset === 'dawn') {
    filters.push('brightness(1.05) saturate(1.08)');
  }
  return filters.length > 0 ? { filter: filters.join(' ') } : undefined;
}

/**
 * Word-wraps `text` into at most `maxLines` lines that fit inside `maxWidth`.
 * Gracefully estimates character width when `ctx.measureText` is unavailable
 * (e.g. lightweight canvas mocks in unit tests).
 * @param {CanvasRenderingContext2D|object} ctx
 * @param {string} text
 * @param {number} maxWidth
 * @param {number} [maxLines=3]
 * @returns {string[]}
 */
export function wrapCanvasText(ctx, text, maxWidth, maxLines = 3) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const limit = Math.max(1, maxLines);
  const widthLimit = Math.max(20, Number(maxWidth) || 320);
  const measure = str =>
    typeof ctx?.measureText === 'function' ? ctx.measureText(str).width : str.length * 10;

  const words = raw.split(/\s+/);
  const lines = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (!current || measure(candidate) <= widthLimit) {
      current = candidate;
    } else {
      lines.push(current);
      if (lines.length === limit) {
        const prev = lines[limit - 1];
        lines[limit - 1] =
          prev.length > 1 ? `${prev.replace(/\s*\S*$/, '').trim() || prev}…` : `${prev}…`;
        return lines;
      }
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, limit);
}

/**
 * Composites a single multi-layer cutscene video export frame onto `outCtx`
 * (Backdrop / Live 2.5HD WebGL2 stage + Actor sprites + Pixel VFX + Screen Flash
 * + Cut-in / Portrait + Dialogue HUD) directly from React state snapshots.
 */
export function drawCompositeExportFrame({
  outCtx,
  width,
  height,
  aspect,
  fit,
  snap,
  webglCanvas,
  vfxCanvas,
  getCachedImageElement,
}) {
  outCtx.fillStyle = '#0a0a12';
  outCtx.fillRect(0, 0, width, height);

  // 1. Backdrop OR Live 2.5HD WebGL2 stage
  if (snap.backdropSrc) {
    const bgImg = getCachedImageElement(snap.backdropSrc);
    if (bgImg) {
      outCtx.drawImage(bgImg, 0, 0, width, height);
    }
  } else if (webglCanvas?.width > 0) {
    const framed = drawAspectFrame(webglCanvas, aspect, { fit });
    if (framed) outCtx.drawImage(framed, 0, 0, width, height);
  }

  // 2. Fallback 2D actor sprites (only when no live 3D WebGL2 stage rendered them in-scene)
  const webglRendered3D = !snap.backdropSrc && Boolean(webglCanvas?.width > 0);
  if (snap.sceneMode === 'live' && !snap.backdropSrc && !webglRendered3D) {
    for (const actor of Object.values(snap.liveActors || {})) {
      if (actor.visible === false) continue;
      const ax = (actor.x / 100) * width;
      const ay = (actor.y / 100) * height;
      const entry = snap.actorSprites?.[actor.id];
      const sprUrl = typeof entry === 'string' ? entry : entry?.url;
      const sprDef = typeof entry === 'object' ? entry?.def : null;
      const sprImg = sprUrl ? getCachedImageElement(sprUrl) : null;
      if (sprImg) {
        outCtx.imageSmoothingEnabled = false;
        if (sprDef?.tileSize) {
          const slice = resolvePreviewSpriteFrame(
            sprDef,
            actor.facing || 'S',
            actor.anim || 'idle',
            0,
            { width: sprImg.naturalWidth, height: sprImg.naturalHeight }
          );
          const sh = Math.round(height * 0.18);
          const sw = Math.round(sh * (slice.sw / Math.max(1, slice.sh)));
          outCtx.save();
          if (slice.mirrorX) {
            outCtx.translate(ax, ay - sh);
            outCtx.scale(-1, 1);
            outCtx.drawImage(sprImg, slice.sx, slice.sy, slice.sw, slice.sh, -sw / 2, 0, sw, sh);
          } else {
            outCtx.drawImage(
              sprImg,
              slice.sx,
              slice.sy,
              slice.sw,
              slice.sh,
              ax - sw / 2,
              ay - sh,
              sw,
              sh
            );
          }
          outCtx.restore();
        } else {
          const sw = Math.round(height * 0.14);
          const sh = Math.round(sw * (sprImg.naturalHeight / Math.max(1, sprImg.naturalWidth)));
          outCtx.drawImage(sprImg, ax - sw / 2, ay - sh, sw, sh);
        }
      } else {
        outCtx.fillStyle = 'rgba(56, 189, 248, 0.85)';
        outCtx.beginPath();
        outCtx.arc(ax, ay, 14, 0, Math.PI * 2);
        outCtx.fill();
      }
    }
  }

  // 3. Pixel VFX canvas layer
  if (vfxCanvas && vfxCanvas.width > 0) {
    outCtx.drawImage(vfxCanvas, 0, 0, width, height);
  }

  // 4. Screen flash / transition overlay
  if (snap.screenFlash) {
    outCtx.save();
    outCtx.globalAlpha = snap.screenFlash.opacity ?? 0.75;
    outCtx.fillStyle = snap.screenFlash.color || '#ffffff';
    outCtx.fillRect(0, 0, width, height);
    outCtx.restore();
  }

  // 5. Cut-in or Multi-Slot Cast Portraits (fallback to single portrait)
  const slotEntries = snap.castSlots
    ? ['left', 'center', 'right']
        .map(k => snap.castSlots[k])
        .filter(s => s?.portraitUrl || s?.portraitSrc)
    : [];
  if (snap.cutinVisible && snap.cutinSrc) {
    const ciImg = getCachedImageElement(snap.cutinSrc);
    if (ciImg) {
      const cw = Math.round(width * 0.52);
      const ch = Math.round(height * 0.52);
      outCtx.drawImage(ciImg, (width - cw) / 2, Math.round(height * 0.08), cw, ch);
    }
  } else if (slotEntries.length > 0) {
    const ps = Math.round(height * 0.24);
    const py = height - Math.round(height * 0.22) - ps - 32;
    for (const entry of slotEntries) {
      const pImg = getCachedImageElement(entry.portraitSrc || entry.portraitUrl);
      if (!pImg) continue;
      const px =
        entry.slot === 'right'
          ? width - ps - 36
          : entry.slot === 'center'
            ? Math.round((width - ps) / 2)
            : 36;
      outCtx.save();
      outCtx.globalAlpha = entry.active ? 1 : 0.68;
      outCtx.drawImage(pImg, px, py, ps, ps);
      if (entry.active) {
        outCtx.strokeStyle = '#5cc4ff';
        outCtx.lineWidth = 3;
        outCtx.strokeRect(px, py, ps, ps);
      }
      outCtx.restore();
    }
  } else if (snap.portraitVisible && snap.portraitSrc) {
    const pImg = getCachedImageElement(snap.portraitSrc);
    if (pImg) {
      const ps = Math.round(height * 0.24);
      outCtx.drawImage(pImg, 36, height - Math.round(height * 0.22) - ps - 32, ps, ps);
    }
  }

  // 6. Dialogue HUD (directly from React state refs, zero DOM scraping)
  const hasDialogue = snap.dialogueText && snap.dialogueText !== '(press Play)';
  if (hasDialogue) {
    const barH = Math.round(height * 0.22);
    const barY = height - barH - 24;
    outCtx.fillStyle = 'rgba(10, 12, 22, 0.88)';
    outCtx.fillRect(32, barY, width - 64, barH);
    outCtx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    outCtx.lineWidth = 2;
    outCtx.strokeRect(32, barY, width - 64, barH);
    if (snap.speaker && snap.speaker !== '—') {
      outCtx.fillStyle = '#f5b841';
      outCtx.font = `bold ${Math.round(height * 0.032)}px system-ui, sans-serif`;
      outCtx.fillText(snap.speaker, 52, barY + Math.round(barH * 0.3));
    }
    const fontSize = Math.round(height * 0.028);
    const lineHeight = Math.round(fontSize * 1.32);
    outCtx.fillStyle = '#f0f0f5';
    outCtx.font = `${fontSize}px system-ui, sans-serif`;
    const wrapped = wrapCanvasText(outCtx, snap.dialogueText, width - 104, 3);
    const startY = barY + Math.round(barH * (wrapped.length > 1 ? 0.54 : 0.68));
    wrapped.forEach((line, i) => {
      outCtx.fillText(line, 52, startY + i * lineHeight);
    });
  }

  // 7. Broadcast @subtitle caption overlay
  if (snap.activeSubtitle?.text) {
    const subFontSize = Math.round(height * 0.026);
    const subLineH = Math.round(subFontSize * 1.3);
    outCtx.font = `600 ${subFontSize}px system-ui, sans-serif`;
    const subLines = wrapCanvasText(outCtx, snap.activeSubtitle.text, width - 120, 2);
    const subPadY = 10;
    const subH = subLines.length * subLineH + subPadY * 2;
    const subW = Math.min(width - 96, Math.round(width * 0.78));
    const subX = Math.round((width - subW) / 2);
    const subY = hasDialogue
      ? height - Math.round(height * 0.22) - 24 - subH - 12
      : height - subH - 28;
    outCtx.fillStyle = 'rgba(10, 12, 22, 0.82)';
    outCtx.fillRect(subX, subY, subW, subH);
    outCtx.fillStyle = '#f4f8ff';
    subLines.forEach((line, i) => {
      outCtx.fillText(line, subX + 18, subY + subPadY + subFontSize + i * subLineH);
    });
  }
}
