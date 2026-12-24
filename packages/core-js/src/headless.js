/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Framework-agnostic headless engine entrypoint (`pixospritz-core/headless`).
 * Exposes the 2.5HD WebGL2 renderer, cutscene runtime, save manager, scene picker,
 * and optical shader library without importing React, `prop-types`, or RPG HUD overlays.
 */

export {
  UnifiedWebGLRenderer,
  buildInstancedSpriteBuffer,
  drawInstancedSprites,
  createInstancedVAO,
  buildViewportCameraMatrices,
  createScopedEventTarget,
} from './engine/core/render/viewport/UnifiedWebGLRenderer.js';
export { default as RenderManager } from './engine/core/render/RenderManager.js';
export { default as ScenePicker } from './engine/core/render/ScenePicker.js';
export {
  FrameCaptureController,
  DeterministicFrameExporter,
  ASPECT_PRESETS,
  drawAspectFrame,
  pickSupportedMimeType,
} from './engine/core/render/FrameCapture.js';
export { default as PxcPlayer } from './engine/core/cutscene/PxcPlayer.js';
export { parsePxcScript } from './engine/core/cutscene/PxcParser.js';
export { default as SaveManager } from './engine/core/persistence/SaveManager.js';
export { snapWorldToTexelGrid } from './engine/core/scene/sprite/spriteDraw.js';
export { effects, EFFECT_NAMES, getEffectDefaults } from './engine/shaders/effects/index.js';
