/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Editor WebGL Renderer
 * ---------------------------------------------------------------
 * Thin Studio Editor facade over `pixospritz-core`'s canonical
 * `UnifiedViewportRenderer` (using core-js `vs.js`/`fs.js`,
 * `LightManager`, `ViewportMeshBuilder`, and `DebugOverlayRenderer`).
 *
 * Eliminates dual rendering pipelines so the editor viewport and
 * live engine runtime share identical shaders, lighting, fog,
 * multi-level geometry, and debug overlay primitives.
 */

import { debug } from '../../../shared/debugLogger.js';
import { evaluateGLTFAnimation } from '../model/mapModels.js';
import {
  IDENTITY_4,
  MAX_VIEWPORT_LIGHTS,
  SKYBOX_PRESETS,
  faceNormal,
  buildUnitCube,
  isPortalSprite,
  buildViewportCameraMatrices,
  getGeometryMaxZ,
  getEffectiveCellTopZ,
  emitMultiLevelStructure,
  screenToCell,
  pickViewportTarget,
  createViewportState,
  disposeViewportState,
  loadViewportAtlasTexture,
  initViewportProgram,
  renderViewportFrame,
} from 'pixospritz-core/engine/core/render/UnifiedViewportRenderer.js';

export const PREVIEW_MAX_LIGHTS = MAX_VIEWPORT_LIGHTS;

export {
  IDENTITY_4,
  SKYBOX_PRESETS,
  faceNormal,
  buildUnitCube,
  isPortalSprite,
  buildViewportCameraMatrices,
  getGeometryMaxZ,
  getEffectiveCellTopZ,
  emitMultiLevelStructure,
  screenToCell,
  pickViewportTarget,
};

export const BUILT_IN_BEHAVIORS = [
  { id: 'wander', label: 'Wander', defaults: { radius: 3, speed: 1 } },
  { id: 'dialog', label: 'Dialog', defaults: { greeting: 'Hello!' } },
  { id: 'chest', label: 'Chest', defaults: { items: [], locked: false } },
  { id: 'trigger', label: 'Trigger', defaults: { once: true, radius: 1 } },
  { id: 'door', label: 'Door', defaults: { portalId: '' } },
];

export const SCRIPT_HOOKS = ['onInteract', 'onEnter', 'onExit', 'onUpdate'];

/** @returns {Record<string, any>} */
export function createMapGLState() {
  return createViewportState();
}

/** @param {Record<string, any>} state */
export function disposeMapGLState(state) {
  return disposeViewportState(state);
}

/**
 * Loads map GL atlas texture via core-js UnifiedViewportRenderer.
 * @param {Record<string, any>} state
 * @param {string|null} textureAtlas
 * @param {Function} [onAtlasLoaded]
 * @returns {Function}
 */
export function loadMapGLAtlasTexture(state, textureAtlas, onAtlasLoaded) {
  return loadViewportAtlasTexture(state, textureAtlas, onAtlasLoaded);
}

/**
 * Initializes canonical core-js shader program for the map editor viewport.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {string|null} [textureAtlas]
 * @param {Function} [onAtlasLoaded]
 */
export function initMapGLProgram(state, gl, textureAtlas, onAtlasLoaded) {
  debug('MapEditor3D', 'Unified core-js WebGL viewport initialized');
  return initViewportProgram(state, gl, textureAtlas, onAtlasLoaded);
}

/**
 * Renders a map editor viewport frame via core-js UnifiedViewportRenderer.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Float32Array|number[]} projectionMatrix
 * @param {Float32Array|number[]} viewMatrix
 * @param {Record<string, any>} camera
 * @param {boolean} showGridFlag
 * @param {number[]|null} cameraPos
 * @param {Record<string, any>} scene
 * @param {number|null} [frameTimeSec] deterministic frame clock in seconds
 */
export function renderMapGLFrame(
  state,
  gl,
  projectionMatrix,
  viewMatrix,
  camera,
  showGridFlag,
  cameraPos,
  scene,
  frameTimeSec = null
) {
  return renderViewportFrame(
    state,
    gl,
    projectionMatrix,
    viewMatrix,
    camera,
    showGridFlag,
    cameraPos,
    scene,
    {
      evaluateAnimation: evaluateGLTFAnimation,
      ...(Number.isFinite(frameTimeSec) ? { frameTimeSec } : {}),
    }
  );
}
