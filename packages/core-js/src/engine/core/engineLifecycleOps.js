/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { detectPerformanceProfile, setSavedQualityTier } from './render/performanceProfile.js';
import { detachDebugOverlays } from './debug/index.js';

/**
 * Stops the main render loop and releases input, audio, UI, zone, and GPU resources.
 * @param {import('./index.js').default} engine
 */
export function closeEngine(engine) {
  if (engine.requestId) {
    cancelAnimationFrame(engine.requestId);
    engine.requestId = null;
  }
  engine.fixedStepper?.reset?.();
  engine.fixedStepAlpha = 0;
  engine.simTick = 0;
  engine.simTime = 0;
  engine.timeScale = 1.0;
  engine._hitStopRemaining = 0;
  engine._timeScaleTimer = 0;
  engine.modeManager?.dispose?.();
  engine.cutsceneManager?.skip?.();
  engine.physicsManager?.clear?.();
  engine.inputManager?.keyboard?.dispose?.();
  engine.inputManager?.mouse?.dispose?.();
  engine.inputManager?.touch?.dispose?.();
  engine.inputManager?.gamepad?.dispose?.();
  engine.inputManager?.clearHooks?.();
  engine.audioSystem?.dispose?.();
  engine.uiManager?.clear?.();
  engine.menuManager?.hide?.();
  engine.uiFocus?.clear?.();
  engine.hud?.reset?.(engine);
  engine.store?.clear?.();
  engine._callbackManager?.clear?.();
  engine._scriptEventListeners?.clear?.();
  engine.saveManager?.dispose?.();
  engine.replayManager?.stop?.();
  if (engine.trophyManager?._syncTimer) {
    clearTimeout(engine.trophyManager._syncTimer);
    engine.trophyManager._syncTimer = null;
  }
  engine.contentDatabase?.clear?.();
  engine.stateRegistry?.clear?.();
  engine.avatarBundleManager?.clear?.();
  engine._worldMerger = null;
  engine.networkManager?.disconnect?.();
  const world = engine.spritz?.world;
  if (world) {
    world._pendingMessage = null;
    world._pendingChoice = null;
    world._selectedMenuAction = null;
    world.isPaused = false;
  }
  const disposedZones = new Set();
  for (const zone of world?.zoneList || []) {
    if (zone && !disposedZones.has(zone)) {
      disposedZones.add(zone);
      zone.dispose?.();
    }
  }
  const activeZone = world?.currentZone;
  if (activeZone && !disposedZones.has(activeZone)) {
    activeZone.dispose?.();
  }
  engine.pixelVfxRenderer?.clear?.();
  engine.resourceManager?.resetGlCaches?.(engine);
  detachDebugOverlays(engine);
  if (Array.isArray(engine._scriptIntervals)) {
    for (const timerId of engine._scriptIntervals) {
      clearInterval(timerId);
    }
    engine._scriptIntervals = [];
  }
  if (engine.context) {
    engine.context.selectedMenuAction = null;
    engine.context.dialogUIMounted = false;
  }
  if (engine.lifecycle.matches('running')) {
    engine.lifecycle.send({ type: 'STOP' });
  }
}

/**
 * Changes the runtime quality tier and applies DPR/FBO/shadow/shader tuning.
 * @param {import('./index.js').default} engine
 * @param {'auto'|'mobile'|'balanced'|'high'} [tier='auto']
 * @param {boolean} [persist=true]
 */
export function setEngineQualityTier(engine, tier = 'auto', persist = true) {
  if (persist) {
    setSavedQualityTier(tier);
  }
  const profile = detectPerformanceProfile({ overrideTier: tier });
  engine.performanceProfile = profile;
  engine.renderManager?.effectManager?.applyPerformanceProfile?.(profile);
  engine.renderManager?.shadowManager?.applyPerformanceProfile?.(profile);
  engine.handleResize();
  engine._callbackManager?.emit?.('quality:changed', { tier, profile });
  if (typeof window !== 'undefined' && engine.mirrorEventsToWindow) {
    window.dispatchEvent(new CustomEvent('pixos:quality-changed', { detail: { tier, profile } }));
  }
  return profile;
}

/**
 * Handles canvas resize events with DPR capping from `performanceProfile.maxDpr`.
 * @param {import('./index.js').default} engine
 */
export function resizeEngine(engine) {
  if (!engine.gl || !engine.ctx) return;

  const displayWidth = engine.canvas?.clientWidth || 0;
  const displayHeight = engine.canvas?.clientHeight || 0;
  if (displayWidth <= 0 || displayHeight <= 0) return;

  const maxDpr = engine.performanceProfile?.maxDpr ?? 2.0;
  const dpr = Math.min(Math.max(1, globalThis.devicePixelRatio || 1), maxDpr);
  const rawWidth = Math.max(1, Math.round(displayWidth * dpr));
  const rawHeight = Math.max(1, Math.round(displayHeight * dpr));
  const maxPixels = engine.performanceProfile?.maxPixels;
  let backingWidth = rawWidth;
  let backingHeight = rawHeight;
  if (Number.isFinite(maxPixels) && maxPixels > 0 && rawWidth * rawHeight > maxPixels) {
    const scale = Math.sqrt(maxPixels / (rawWidth * rawHeight));
    backingWidth = Math.max(1, Math.floor(rawWidth * scale));
    backingHeight = Math.max(1, Math.floor(rawHeight * scale));
  }

  if (
    engine.canvas.width !== backingWidth ||
    engine.canvas.height !== backingHeight ||
    engine._lastClientWidth !== displayWidth ||
    engine._lastClientHeight !== displayHeight
  ) {
    engine._lastClientWidth = displayWidth;
    engine._lastClientHeight = displayHeight;
    engine.canvas.width = backingWidth;
    engine.canvas.height = backingHeight;

    if (engine.hudCanvas) {
      engine.hudCanvas.width = displayWidth;
      engine.hudCanvas.height = displayHeight;
    }

    engine.width = backingWidth;
    engine.height = backingHeight;

    engine.gl.viewport(0, 0, backingWidth, backingHeight);

    if (engine.renderManager && engine.renderManager.handleResize) {
      engine.renderManager.handleResize(backingWidth, backingHeight, displayWidth, displayHeight);
    }

    if (engine.hud && engine.hud.handleResize) {
      engine.hud.handleResize(displayWidth, displayHeight);
    }
  }
}
