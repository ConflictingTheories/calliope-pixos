/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

// Transition shader imports
import crossVs from '../../shaders/transition/cross/vs.js';
import crossFs from '../../shaders/transition/cross/fs.js';
import crossBlurVs from '../../shaders/transition/crossBlur/vs.js';
import crossBlurFs from '../../shaders/transition/crossBlur/fs.js';
import swirlVs from '../../shaders/transition/swirl/vs.js';
import swirlFs from '../../shaders/transition/swirl/fs.js';
import blurFs from '../../shaders/transition/blur/fs.js';
import fadeVs from '../../shaders/transition/fade/vs.js';
import fadeFs from '../../shaders/transition/fade/fs.js';

// Skybox shader imports (all skyboxes share the canonical skybox/vs.js vertex shader)
import skyboxVs from '../../shaders/skybox/vs.js';
import morningFs from '../../shaders/skybox/morning/fs.js';
import skyFs from '../../shaders/skybox/sky/fs.js';
import sunsetFs from '../../shaders/skybox/sunset/fs.js';
import matrixFs from '../../shaders/skybox/matrix/fs.js';
import neonFs from '../../shaders/skybox/neon/fs.js';
import cosmicFs from '../../shaders/skybox/cosmic/fs.js';
import textureFs from '../../shaders/skybox/texture/fs.js';

const SKYBOX_FRAGMENT_SHADERS = {
  morning: morningFs,
  sky: skyFs,
  sunset: sunsetFs,
  matrix: matrixFs,
  neon: neonFs,
  texture: textureFs,
  cosmic: cosmicFs,
};

/**
 * Fetches vertex and fragment shader source code for transition effects.
 * @param {string} type - The type of transition effect (e.g., 'fade', 'cross', 'swirl').
 * @returns {[string, string]} An array containing the vertex shader source and fragment shader source.
 */
export function fetchTransitionShaderFiles(type) {
  const t = (type || '').toLowerCase();

  if (t === 'cross') {
    return [crossVs(), crossFs()];
  }
  if (t === 'crossblur' || t === 'cross-blur') {
    return [crossBlurVs(), crossBlurFs()];
  }
  if (t === 'swirl') {
    return [swirlVs(), swirlFs()];
  }
  if (t === 'blur' || t === 'blur-in' || t === 'blur-out') {
    return [crossVs(), blurFs()];
  }
  // Default to fade transition; also handles 'fade', 'fade-in', 'fade-out'.
  return [fadeVs(), fadeFs()];
}

/**
 * Fetches vertex and fragment shader source code for skybox effects.
 * @param {string} type - The type of skybox effect (e.g., 'cosmic', 'morning', 'sky').
 * @returns {[string, string]} An array containing the vertex shader source and fragment shader source.
 */
export function fetchSkyboxShaderFiles(type) {
  const t = (type || '').toLowerCase();
  const fsLoader = SKYBOX_FRAGMENT_SHADERS[t] || cosmicFs;
  return [skyboxVs(), fsLoader()];
}
