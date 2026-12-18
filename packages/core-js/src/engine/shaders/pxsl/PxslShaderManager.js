/**
 * ═══════════════════════════════════════════════════════════════════════════
 *                    PXSL Shader Manager (Unified Facade)
 * ═══════════════════════════════════════════════════════════════════════════
 * Copyright (c) 2020-2025 Kyle Derby MacInnis
 *
 * Thin compatibility facade over the canonical `ShaderManager` in
 * `engine/core/render/ShaderManager.js` so PXSL and GLSL compilation,
 * introspection, caching, and hot-reload share one single implementation.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import CoreShaderManager, {
  compileGlShader,
  introspectGlProgram,
  linkGlProgram,
} from '../../core/render/ShaderManager.js';

/**
 * ShaderManager class.
 */
export class ShaderManager extends CoreShaderManager {
  /**
   * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
   */
  constructor(gl) {
    super(gl);
  }

  /**
   * Create a WebGL shader program from source with automatic attribute/uniform introspection.
   * @param {string} vsSource
   * @param {string} fsSource
   * @param {string} [name='unnamed']
   * @returns {WebGLProgram}
   */
  createProgram(vsSource, fsSource, name = 'unnamed') {
    return linkGlProgram(this.gl, vsSource, fsSource, { label: name, introspect: true });
  }

  /**
   * Compile a single shader stage with line-numbered diagnostics.
   * @param {number} type
   * @param {string} source
   * @param {string} [name='shader']
   * @returns {WebGLShader}
   */
  compileShader(type, source, name = 'shader') {
    return compileGlShader(this.gl, type, source, name);
  }

  /**
   * Introspect a program's active attributes and uniforms.
   * @param {WebGLProgram} program
   */
  introspectProgram(program) {
    introspectGlProgram(this.gl, program);
  }
}

export default ShaderManager;
