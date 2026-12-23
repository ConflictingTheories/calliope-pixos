/**
 * Multi-layer composite video export controller for CutscenePlayer
 * (Backdrop + WebGL2 3D stage + Sprites + VFX + HUD + Audio capture).
 */

import {
  ASPECT_PRESETS,
  DeterministicFrameExporter,
  createAudioCaptureBus,
} from 'pixospritz-core/engine/core/render/FrameCapture.js';
import { downloadBlob } from '../../shared/utils/downloadBlob.js';
import { drawCompositeExportFrame } from './cutsceneStageCompositor.js';

/**
 * Returns a decoded `HTMLImageElement` from a shared URL cache (or initiates loading).
 * @param {Map<string, HTMLImageElement>} cache
 * @param {string|null|undefined} url
 * @returns {HTMLImageElement|null}
 */
export function getCachedImageElement(cache, url) {
  if (!url || typeof Image === 'undefined') return null;
  const existing = cache.get(url);
  if (existing) return existing.complete && existing.naturalWidth > 0 ? existing : null;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  cache.set(url, img);
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/**
 * Records a full cutscene playback into a downloadable WebM/MP4 video file.
 */
export async function runCutsceneVideoExport({
  aspect = '16:9',
  format = 'auto',
  fit = 'cover',
  eventsLength,
  stageEl,
  setIsExporting,
  onExportProgress,
  exportAudioBusRef,
  exportContextRef,
  exportStateRef,
  renderWebGLStageRef,
  webglStageCanvasRef,
  vfxCanvasRef,
  imageObjCacheRef,
  runPlayback,
  waitMs,
}) {
  if (!eventsLength || !stageEl) {
    return null;
  }

  setIsExporting(true);
  onExportProgress?.({
    status: 'initializing',
    progress: 0,
    message: 'Initializing 2.5HD cutscene capture...',
  });

  const aspectSpec = ASPECT_PRESETS[aspect] || ASPECT_PRESETS['16:9'];
  const width = aspectSpec.width || 1280;
  const height = aspectSpec.height || 720;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    setIsExporting(false);
    return null;
  }

  const targetFps = 30;
  const frameIntervalMs = 1000 / targetFps;
  const audioBus = createAudioCaptureBus();
  exportAudioBusRef.current = audioBus;
  if (audioBus) {
    await audioBus.resume();
  }
  const exporter = new DeterministicFrameExporter(outCanvas, {
    width,
    height,
    fps: targetFps,
    bitrate: 4_500_000,
    format,
    audioStream: audioBus?.stream || null,
    realtime: true,
  });

  let rafId = null;
  let frameCount = 0;
  let lastFrameTime = 0;
  const renderAndCapture = () => {
    renderWebGLStageRef.current?.();
    drawCompositeExportFrame({
      outCtx,
      width,
      height,
      aspect,
      fit,
      snap: exportStateRef.current,
      webglCanvas: webglStageCanvasRef.current,
      vfxCanvas: vfxCanvasRef.current,
      getCachedImageElement: url => getCachedImageElement(imageObjCacheRef.current, url),
    });
    exporter.captureFrame();
    frameCount += 1;
  };
  const tickExport = now => {
    if (!lastFrameTime || now - lastFrameTime >= frameIntervalMs) {
      lastFrameTime = now - ((now - lastFrameTime) % frameIntervalMs || 0);
      renderAndCapture();
    }
    rafId = requestAnimationFrame(tickExport);
  };

  try {
    exporter.start();
    exportContextRef.current = {
      stopRecording: () => {
        if (rafId) cancelAnimationFrame(rafId);
        exporter.cancel();
        exportAudioBusRef.current?.dispose();
        exportAudioBusRef.current = null;
      },
    };
    renderAndCapture();
    lastFrameTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    rafId = requestAnimationFrame(tickExport);

    await runPlayback({
      forExport: true,
      onStepProgress: (processed, total) => {
        const progress = 5 + Math.round((processed / Math.max(1, total)) * 85);
        onExportProgress?.({
          status: 'recording',
          progress,
          message: `Recording event ${processed} of ${total}`,
          event: processed,
          total,
        });
      },
    });
    await waitMs(350);
  } catch (err) {
    if (rafId) cancelAnimationFrame(rafId);
    exporter.cancel();
    exportAudioBusRef.current?.dispose();
    exportAudioBusRef.current = null;
    setIsExporting(false);
    onExportProgress?.({
      status: 'error',
      progress: 0,
      message: err?.message || 'Export failed.',
    });
    return null;
  }

  if (rafId) cancelAnimationFrame(rafId);
  onExportProgress?.({
    status: 'finalizing',
    progress: 94,
    message: 'Finalizing video...',
  });
  const result = await exporter.finish();
  exportAudioBusRef.current?.dispose();
  exportAudioBusRef.current = null;
  exportContextRef.current = null;
  setIsExporting(false);

  const blob = result?.blob;
  const exportExt = result?.format || 'webm';
  if (blob) {
    downloadBlob(blob, `cutscene-export-${Date.now()}.${exportExt}`, { revokeMs: 60000 });
  }
  onExportProgress?.({
    status: 'complete',
    progress: 100,
    message: `Export complete! ${frameCount} frames (${result?.hasAudio ? 'video+audio' : 'video'}, ${result?.mode || 'mediarecorder'})`,
  });

  return {
    success: Boolean(blob),
    frames: frameCount,
    duration: frameCount / targetFps,
    size: blob?.size || 0,
    format: exportExt,
    hasAudio: Boolean(result?.hasAudio),
    mode: result?.mode || 'mediarecorder',
  };
}
