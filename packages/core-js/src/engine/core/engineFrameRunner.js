/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Boot and per-frame render orchestration helpers extracted from `GLEngine`
 * so `core/index.js` remains a concise lifecycle & service facade.
 */

import RenderManager from './render/RenderManager.js';
import ResourceManager from './resource/ResourceManager.js';
import { detectPerformanceProfile } from './render/performanceProfile.js';
import {
  attachFlagDebugInfo,
  attachWebglDebugInfo,
  updateDebugInformation,
} from './debug/index.js';

/**
 * Initializes WebGL2, 2D HUD canvas, input/audio/render managers, and boots the Spritz game.
 * @param {import('./index.js').default} engine
 * @param {import('./index.js').SpritzGame} spritz
 * @returns {Promise<void>}
 */
export async function initEngineInstance(engine, spritz) {
  if (!engine.lifecycle.matches('constructed') && !engine.lifecycle.matches('stopped')) {
    throw new Error(`GLEngine: cannot init from lifecycle state "${engine.lifecycle.state}"`);
  }

  engine.lifecycle.send({ type: 'INIT_START' });

  try {
    /** @type {CanvasRenderingContext2D|null} */
    const ctx = engine.hudCanvas.getContext('2d');
    const profile = engine.performanceProfile || detectPerformanceProfile();
    engine.performanceProfile = profile;
    /** @type {WebGL2RenderingContext|null} */
    const gl = engine.canvas.getContext('webgl2', {
      alpha: false,
      antialias: profile.canvasAntialias,
      depth: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    engine._hudDirty = true;

    if (!gl) {
      throw new Error('WebGL: unable to initialize');
    }
    if (!ctx) {
      throw new Error('Canvas: unable to initialize HUD');
    }

    ctx.canvas.width = gl.canvas.clientWidth || gl.canvas.width || engine.width;
    ctx.canvas.height = gl.canvas.clientHeight || gl.canvas.height || engine.height;

    engine.gl = gl;
    engine.ctx = ctx;
    engine.frameCount = 0;

    engine.spritz = spritz;
    engine.fullscreen = false;

    if (spritz.manifest) {
      engine.trophyManager.loadFromManifest(spritz.manifest);
    }

    engine.time = performance.now();
    engine.fixedStepper.reset();
    engine.fixedStepAlpha = 0;
    engine.simTick = 0;
    engine.simTime = 0;

    engine.inputManager.init();
    if (spritz.manifest?.controls) {
      engine.inputManager.loadControlConfig(spritz.manifest.controls, { asManifestDefaults: true });
    }
    const ctrlGameKey = String(spritz.manifest?.id || spritz.manifest?.title || 'global')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-');
    engine.inputManager.loadPlayerControlOverrides(ctrlGameKey);

    engine.audioSystem.init().catch(() => {
      // AudioContext may be suspended until user interaction; that's OK.
    });

    engine.hud.init();

    if (!engine.resourceManager) {
      engine.resourceManager = engine.context.registerService(
        'resources',
        new ResourceManager(engine)
      );
    }

    if (!engine.renderManager) {
      engine.renderManager = engine.context.registerService('renderer', new RenderManager(engine));
    }

    engine.onBootProgress?.({
      stage: 'renderer',
      label: 'Initializing WebGL2 renderer…',
      percent: 25,
    });
    engine.renderManager.init();

    engine.onBootProgress?.({
      stage: 'world',
      label: 'Loading cartridge & world assets…',
      percent: 55,
    });
    await spritz.init(engine);
    engine.onBootProgress?.({ stage: 'scene', label: 'Starting scene…', percent: 90 });

    attachWebglDebugInfo(engine);
    attachFlagDebugInfo(engine);

    engine.lifecycle.send({ type: 'INIT_OK' });
  } catch (err) {
    engine.lifecycle.send({ type: 'INIT_FAIL' });
    throw err;
  }
}

/**
 * Executes a single engine frame: HUD clear, input/picking, fixed-step simulation,
 * shadow pass, main scene + post-FX pass, frame captures, cutscenes, and 2D HUD overlays.
 * @param {import('./index.js').default} engine
 */
export function renderEngineFrame(engine) {
  if (!engine.lifecycle.matches('running')) return;

  engine.frameCount++;
  if (engine.renderManager && engine.renderManager.resetDebugCounters) {
    engine.renderManager.resetDebugCounters();
  }
  if (engine.renderManager && engine.renderManager.resetFrameStats) {
    engine.renderManager.resetFrameStats();
  }

  const cePre = engine.renderManager?.cameraEffects;
  const fadeAlphaPre = cePre?.getFadeColor?.()?.[3] ?? 0;
  const flashAlphaPre = cePre?.getFlashColor?.()?.[3] ?? 0;
  const hudHas2DContent = Boolean(
    engine.debug ||
    engine.debugHeightOverlay ||
    engine.debugHitboxes ||
    engine.hud.activeElements?.size > 0 ||
    engine.hud.damagePopups?.popups?.length > 0 ||
    engine.hud.damagePopups?.banner ||
    engine.hud.damagePopups?.comboBanner ||
    engine.hud.inventoryUI?.visible ||
    engine.hud.backdropImage ||
    engine.hud.cutoutImages?.length > 0 ||
    engine.hud._cachedTextbox ||
    engine.menuManager?.getActive?.() ||
    engine.pixelVfxRenderer?.activeEffects?.length > 0 ||
    fadeAlphaPre > 0.001 ||
    flashAlphaPre > 0.001
  );
  if (hudHas2DContent || engine._hudDirty) {
    engine.hud.clearHud();
    engine._hudDirty = hudHas2DContent;
  }
  if (engine.debug && engine.hud.drawModeLabel) engine.hud.drawModeLabel();
  const fxActive = Boolean(engine.renderManager?.effectManager?.activeEffects?.length > 0);
  if (!fxActive) {
    engine.renderManager.clearScreen();
  }

  const timestamp = performance.now();
  const rawFrameMs = Math.max(0, timestamp - engine.time);
  engine.time = timestamp;

  const clampedRawMs = Math.min(rawFrameMs, 100);
  engine.timer.rawFrameMs = rawFrameMs;
  engine.timer.rawDtMs = clampedRawMs;
  engine.timer.deltaTime = clampedRawMs;

  if (engine.frameCount > 1 && rawFrameMs > 0) {
    engine.renderManager?.recordFrameTime?.(rawFrameMs);
  }

  if (engine.audioSystem?.reverbZones?.size > 0) {
    const avPos =
      engine.spritz?.world?.avatar?.pos || engine.spritz?.world?.currentZone?.avatar?.pos || null;
    if (avPos) {
      const ax = Array.isArray(avPos) ? avPos[0] : (avPos.x ?? 0);
      const ay = Array.isArray(avPos) ? avPos[1] : (avPos.y ?? 0);
      const az = Array.isArray(avPos) ? (avPos[2] ?? 0) : (avPos.z ?? 0);
      engine.audioSystem.updateReverbZones(ax, ay, az);
    }
  }

  engine.inputManager.update();

  if (
    !engine.isPickerLocked() &&
    engine.modeManager.hasPicker() &&
    engine.inputManager.isActionPressed('select')
  ) {
    engine.getSelectedObject('sprite|object|tile');
  }

  const rawDelta = clampedRawMs / 1000;
  const isPausedOrLocked = Boolean(engine.isGameplayLocked() || engine.spritz?.world?.isPaused);
  const preHitStop = engine._hitStopRemaining > 0;
  const scaledDeltaMs = isPausedOrLocked
    ? 0
    : Math.min(clampedRawMs * (preHitStop ? 0 : engine.timeScale), 100);
  engine.timer.dtMs = scaledDeltaMs;
  engine.timer.dtSec = scaledDeltaMs / 1000;

  // 1. Update gameplay modes, particles, and cutscenes BEFORE physics & shadow pass
  //    so movement, camera snaps, and cutscene cues are 100% frame-synchronized.
  if (!preHitStop) {
    engine.modeManager.update(timestamp, scaledDeltaMs);
    if (!isPausedOrLocked && engine.renderManager && engine.renderManager.updateParticles) {
      engine.renderManager.updateParticles(timestamp, scaledDeltaMs);
    }
  }
  engine.cutsceneManager.update(rawDelta * 1000);

  // 2. Step fixed-timestep physics & simulation
  const { isHitStopped } = isPausedOrLocked
    ? { isHitStopped: false }
    : engine.stepSimulation(rawDelta, timestamp);

  if (!isHitStopped && !isPausedOrLocked && !engine.inputManager.handleInput(timestamp)) {
    engine.spritz.update(timestamp);
  }

  const currentMode = engine.modeManager.getMode();
  if (currentMode && engine.inputManager.getMode() !== currentMode) {
    engine.inputManager.setMode(currentMode);
  }

  if (engine.renderManager) {
    engine.renderManager.cameraEffects?.update(rawDelta);
    engine.renderManager.camera?.updateRig?.(rawDelta);
  }

  engine.spritz?.world?.networkAvatarManager?.tickInterpolation?.(timestamp);
  engine.networkManager?.tickReconciliation?.(clampedRawMs);

  const gl = engine.renderManager.engine.gl;

  // 3. Directional shadow pass (now reflects current-frame mode/cutscene/physics state)
  const shadowSkip = Boolean(
    engine.renderManager.shadowManager?.shouldSkipPass?.(engine.frameCount)
  );
  if (!shadowSkip && engine.renderManager.beginShadowPass?.()) {
    try {
      engine.spritz.render(engine);
    } finally {
      engine.renderManager.endShadowPass();
    }
  }

  // 4. Main 2.5HD scene + skybox + particles + post-processing
  engine.renderManager.beginScene();

  const hasActiveZone = Boolean(engine.spritz?.world?.currentZone);
  if (hasActiveZone) {
    engine.renderManager._deferSkyboxToZone = true;
  } else {
    engine.renderManager._deferSkyboxToZone = false;
    gl.depthMask(false);
    engine.renderManager.renderSkybox();
    gl.depthMask(true);
  }
  engine.renderManager.activateShaderProgram();

  engine.spritz.render(engine);
  if (engine.renderManager._deferSkyboxToZone) {
    engine.renderManager._deferSkyboxToZone = false;
    engine.renderManager.renderSkybox();
    engine.renderManager.activateShaderProgram();
  }

  if (engine.renderManager && engine.renderManager.renderParticles) {
    engine.renderManager.renderParticles();
  }

  engine.renderManager.endScene(timestamp);

  if (engine._pendingFrameCaptures.length > 0) {
    const captures = engine._pendingFrameCaptures.splice(0, engine._pendingFrameCaptures.length);
    for (const runCapture of captures) {
      try {
        runCapture();
      } catch {
        // Best-effort capture callback
      }
    }
  }

  engine.renderManager.updateTransition();

  if (engine.debugHeightOverlay && engine.hud.drawHeightDebugOverlay) {
    engine.hud.drawHeightDebugOverlay();
  }
  if (engine.debugHitboxes && engine.hud.drawHitboxDebugOverlay) {
    engine.hud.drawHitboxDebugOverlay();
  }

  if (engine.hud.renderInventory) {
    engine.hud.renderInventory();
  }

  if (engine.hud.renderActiveElements) {
    engine.hud.renderActiveElements();
  }

  engine.pixelVfxRenderer.render(rawDelta);

  const ce = engine.renderManager?.cameraEffects;
  if (ce && engine.ctx && engine.hudCanvas) {
    const fadeColor = typeof ce.getFadeColor === 'function' ? ce.getFadeColor() : null;
    if (fadeColor && fadeColor[3] > 0.001) {
      engine.ctx.save();
      engine.ctx.fillStyle = `rgba(${Math.round((fadeColor[0] ?? 0) * 255)}, ${Math.round((fadeColor[1] ?? 0) * 255)}, ${Math.round((fadeColor[2] ?? 0) * 255)}, ${Math.max(0, Math.min(1, fadeColor[3]))})`;
      engine.ctx.fillRect(0, 0, engine.hudCanvas.width, engine.hudCanvas.height);
      engine.ctx.restore();
    }
    const flashColor = typeof ce.getFlashColor === 'function' ? ce.getFlashColor() : null;
    if (flashColor && flashColor[3] > 0.001) {
      engine.ctx.save();
      engine.ctx.fillStyle = `rgba(${Math.round((flashColor[0] ?? 1) * 255)}, ${Math.round((flashColor[1] ?? 1) * 255)}, ${Math.round((flashColor[2] ?? 1) * 255)}, ${Math.max(0, Math.min(1, flashColor[3]))})`;
      engine.ctx.fillRect(0, 0, engine.hudCanvas.width, engine.hudCanvas.height);
      engine.ctx.restore();
    }
  }

  updateDebugInformation(engine);

  engine.requestId = requestAnimationFrame(engine.render);
}
