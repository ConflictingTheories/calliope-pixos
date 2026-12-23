/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PXSL - PixoSpritz Shader Language
 * Main entry point for the PXSL shader system.
 */

export { PXSLTranspiler } from './transpiler.js';
export { default as ShaderManager } from '../../core/render/ShaderManager.js';
export { PXSL_BUILTINS, PXSL_TYPE_ALIASES } from './specification.js';
export { SHADER_LIBRARY } from './library.js';

// Re-export everything as default
import { PXSLTranspiler } from './transpiler.js';
import ShaderManager from '../../core/render/ShaderManager.js';
import { SHADER_LIBRARY } from './library.js';

export default {
  PXSLTranspiler,
  ShaderManager,
  SHADER_LIBRARY,
};
