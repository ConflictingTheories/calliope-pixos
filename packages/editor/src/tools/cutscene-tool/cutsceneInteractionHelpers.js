/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { projectMapCoordsToStage } from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';
import {
  hasPixelVfx,
  registerPxfxSource,
} from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';

/**
 * Lazily fetches and registers a `.pxfx` preset through the cutscene assetLoader.
 * @param {string} rawPreset
 * @param {Function|null|undefined} assetLoader
 * @returns {Promise<string>}
 */
export async function ensurePxfxPresetRegistered(rawPreset, assetLoader) {
  const p = String(rawPreset || '').trim();
  if (!p || !/\.pxfx$/i.test(p) || hasPixelVfx(p)) return p;
  if (typeof assetLoader !== 'function') return p;
  try {
    const uri = await assetLoader(p);
    if (!uri) return p;
    const resp = await fetch(uri);
    const src = await resp.text();
    if (src) {
      const id = registerPxfxSource(src, p);
      if (id) return id;
    }
  } catch {
    /* fall back to generic particle preset */
  }
  return p;
}

/**
 * Spawns a timed preview VFX instance on the cutscene stage.
 * @param {Record<string, any>} params
 * @param {Record<string, any>} ctx
 */
export async function spawnCutscenePreviewVfx(
  { preset, x, y, z, targetId = null, duration = 750, count = 20, args = {} },
  {
    assetLoader,
    stopFlag,
    playing,
    nextIdRef,
    liveActorsRef,
    mapWidth,
    mapHeight,
    setActiveVfxList,
    scheduleTimer,
  }
) {
  const resolvedPreset = await ensurePxfxPresetRegistered(preset || 'spark', assetLoader);
  if (stopFlag.current && playing) return;
  const id = nextIdRef.current++;
  const actor = targetId ? liveActorsRef.current?.[targetId] : null;
  const mapX = Number.isFinite(Number(x))
    ? Number(x)
    : Number.isFinite(actor?.mapX)
      ? actor.mapX
      : mapWidth / 2;
  const mapY = Number.isFinite(Number(y))
    ? Number(y)
    : Number.isFinite(actor?.mapY)
      ? actor.mapY
      : mapHeight / 2;
  const mapZ = Number.isFinite(Number(z))
    ? Number(z)
    : Number.isFinite(actor?.mapZ)
      ? actor.mapZ + 0.75
      : 0.65;
  const projected = projectMapCoordsToStage(mapX, mapY, mapWidth, mapHeight);
  const isPx = hasPixelVfx(resolvedPreset);
  const effectiveDur = Math.max(duration || 750, isPx ? 1100 : 750);
  const instance = {
    id,
    preset: resolvedPreset,
    x: projected.x,
    y: projected.y,
    mapX,
    mapY,
    z: mapZ,
    use2dPixelVfx: isPx,
    count,
    args,
    seed: id,
    startedAt: performance.now(),
    duration: effectiveDur,
  };
  setActiveVfxList(prev => [...prev, instance]);
  scheduleTimer(() => {
    setActiveVfxList(prev => prev.filter(item => item.id !== id));
  }, effectiveDur);
}

/**
 * Displays a branching cutscene choice prompt and resolves with the selected index.
 * @param {any[]} options
 * @param {{ setPendingChoice: Function, waitInputCleanupRef: { current: any } }} ctx
 * @returns {Promise<number>}
 */
export function promptCutsceneChoice(options, { setPendingChoice, waitInputCleanupRef }) {
  if (!Array.isArray(options) || options.length === 0) return Promise.resolve(0);
  return new Promise(resolve => {
    const finish = idx => {
      setPendingChoice(null);
      if (waitInputCleanupRef.current === cancel) waitInputCleanupRef.current = null;
      resolve(idx);
    };
    const cancel = () => {
      setPendingChoice(null);
      resolve(0);
    };
    waitInputCleanupRef.current = cancel;
    setPendingChoice({ options, onSelect: finish });
  });
}

/**
 * Waits for pointer click inside the cutscene stage or Enter/Space/ArrowRight keypress.
 * @param {{ stopFlag: { current: boolean }, stageRef: { current: any }, waitInputCleanupRef: { current: any } }} ctx
 * @returns {Promise<void>}
 */
export function waitForCutsceneStageInput({ stopFlag, stageRef, waitInputCleanupRef }) {
  return new Promise(resolve => {
    if (stopFlag.current) {
      resolve();
      return;
    }
    const cleanup = () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      if (waitInputCleanupRef.current === cleanup) waitInputCleanupRef.current = null;
    };
    const finish = () => {
      cleanup();
      resolve();
    };
    const onPointerDown = e => {
      if (stageRef.current && !stageRef.current.contains(e.target)) return;
      if (e.target && typeof e.target.closest === 'function') {
        if (e.target.closest('[data-player-control]')) return;
      }
      finish();
    };
    const onKeyDown = e => {
      const t = e.target;
      if (
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.tagName === 'SELECT' ||
          t.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
        finish();
      }
    };
    waitInputCleanupRef.current = cleanup;
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
  });
}

/**
 * Runs a stepped animated transition overlay with an optional midpoint callback.
 * @param {Record<string, any>} params
 * @param {Record<string, any>} ctx
 */
export async function animateCutsceneTransition(
  { effect = 'fade', direction = 'out', durationMs = 450, onMidpoint = null },
  { stopFlag, playing, setTransitionOverlay, waitMs }
) {
  const name = String(effect || 'fade').toLowerCase();
  const dur = Math.max(80, Number(durationMs) || 400);
  const steps = Math.max(6, Math.min(60, Math.round(dur / 24)));
  const stepMs = Math.max(12, Math.round(dur / steps));
  let midpointFired = false;
  for (let s = 0; s <= steps; s++) {
    if (stopFlag.current && playing) break;
    const progress = s / steps;
    setTransitionOverlay({ effect: name, direction, duration: dur, progress });
    if (!midpointFired && progress >= 0.5 && typeof onMidpoint === 'function') {
      midpointFired = true;
      onMidpoint();
    }
    if (s < steps) await waitMs(stepMs);
  }
  setTransitionOverlay(null);
}
