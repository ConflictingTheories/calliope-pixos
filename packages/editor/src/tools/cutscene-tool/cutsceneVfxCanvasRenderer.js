import { createPixelVfx, hasPixelVfx } from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import {
  projectWorldToScreenPercent,
  getEffectiveCellTopZ,
} from 'pixospritz-core/engine/core/render/viewport/UnifiedWebGLRenderer.js';
import { getVfxPalette } from './cutscenePreviewHelpers.js';

/**
 * Starts the Canvas 2D particle/PixelVfx overlay render loop for CutscenePlayer.
 * Returns a cleanup function to cancel the animation frame loop.
 */
export function startCutsceneVfxOverlayLoop({
  canvas,
  activeVfxList,
  sceneMode,
  backdropSrc,
  liveMapData,
  liveCameraBundle,
}) {
  if (!canvas) return undefined;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  const isWebGL3D = sceneMode === 'live' && !backdropSrc && liveMapData?.cells?.length > 0;
  const canvasVfx = isWebGL3D ? activeVfxList.filter(fx => hasPixelVfx(fx.preset)) : activeVfxList;

  if (canvasVfx.length === 0) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    return undefined;
  }

  let rafId = null;
  const instances = canvasVfx.map(fx => ({
    ...fx,
    effect: null,
    frame: null,
    offscreen: null,
    offCtx: null,
  }));

  const renderFrame = ts => {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || 640));
    const h = Math.max(1, Math.round(rect.height || 360));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.clearRect(0, 0, w, h);
    const now = ts || performance.now();

    for (const fx of instances) {
      const elapsed = Math.max(0, now - fx.startedAt);
      let stageX = fx.x;
      let stageY = fx.y;
      if (isWebGL3D && Number.isFinite(fx.mapX) && Number.isFinite(fx.mapY)) {
        const groundZ = Math.max(
          0,
          getEffectiveCellTopZ(
            liveMapData.cells,
            liveMapData.heights || [],
            liveMapData.tiles || {},
            liveMapData.geometry || {},
            Math.floor(fx.mapX),
            Math.floor(fx.mapY)
          )
        );
        const proj = projectWorldToScreenPercent(
          fx.mapX + 0.5,
          fx.mapY + 0.5,
          groundZ + (Number.isFinite(fx.z) ? fx.z : 0.75),
          liveCameraBundle.projectionMatrix,
          liveCameraBundle.viewMatrix
        );
        if (proj) {
          stageX = proj.x;
          stageY = proj.y;
        }
      }
      const cx = (stageX / 100) * w;
      const cy = (stageY / 100) * h;
      const progress = Math.min(1, elapsed / Math.max(200, fx.duration || 800));
      const palette = getVfxPalette(fx.preset);

      if (hasPixelVfx(fx.preset)) {
        if (!fx.effect || fx.frame?.w !== w || fx.frame?.h !== h) {
          fx.effect = createPixelVfx(fx.preset, {
            x: cx,
            y: cy,
            count: fx.count,
            seed: fx.seed,
            duration: (fx.duration || 800) / 1000,
            ...(fx.args || {}),
          });
          fx.frame = { w, h, data: new Uint32Array(w * h) };
          if (typeof document !== 'undefined') {
            fx.offscreen = document.createElement('canvas');
            fx.offscreen.width = w;
            fx.offscreen.height = h;
            fx.offCtx = fx.offscreen.getContext('2d');
          }
        }
        fx.frame.data.fill(0);
        fx.effect.seek(elapsed / 1000);
        fx.effect.draw(fx.frame, 'back');
        fx.effect.draw(fx.frame, 'front');
        if (fx.offCtx && fx.offscreen) {
          const img = fx.offCtx.createImageData(w, h);
          new Uint32Array(img.data.buffer).set(fx.frame.data);
          fx.offCtx.putImageData(img, 0, 0);
          ctx.drawImage(fx.offscreen, 0, 0);
        }
        continue;
      }

      const count = fx.count || 20;
      ctx.save();
      ctx.globalAlpha = Math.max(0, (1 - progress) * 0.75);
      ctx.strokeStyle = palette[0];
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 8 + progress * 48, 0, Math.PI * 2);
      ctx.stroke();

      for (let p = 0; p < count; p++) {
        const angle = (p / count) * Math.PI * 2 + (fx.seed || 0) * 0.7;
        const speedFactor = 0.5 + ((p * 37) % 10) / 10;
        const dist = progress * 56 * speedFactor;
        const px = cx + Math.cos(angle) * dist;
        const py = cy + Math.sin(angle) * dist - progress * 14;
        const size = Math.max(2, Math.round((1 - progress * 0.65) * 6));
        ctx.fillStyle = palette[p % palette.length];
        ctx.globalAlpha = Math.max(0, 1 - progress);
        ctx.fillRect(Math.round(px - size / 2), Math.round(py - size / 2), size, size);
      }

      ctx.globalAlpha = Math.max(0, 1 - progress * 0.85);
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillStyle = palette[0];
      ctx.textAlign = 'center';
      ctx.fillText(String(fx.preset || 'vfx'), cx, cy - 20 - progress * 10);
      ctx.restore();
    }

    rafId = requestAnimationFrame(renderFrame);
  };

  rafId = requestAnimationFrame(renderFrame);
  return () => {
    if (rafId) cancelAnimationFrame(rafId);
  };
}
