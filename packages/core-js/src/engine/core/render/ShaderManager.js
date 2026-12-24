/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

// Absolute imports
import { PXSLTranspiler } from '../../shaders/pxsl/transpiler.js';
import { debug } from '../../utils/debugLogger.js';
import { disposeLightUboState } from './lighting/lightUbo.js';
import { disposeFrameUboState } from './lighting/frameUbo.js';
import { initMainShaderForManager } from './mainShaderInit.js';

/**
 * Compile a single WebGL shader stage with line-numbered error diagnostics.
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {number} type - gl.VERTEX_SHADER or gl.FRAGMENT_SHADER
 * @param {string} source
 * @param {string} [label='shader']
 * @returns {WebGLShader}
 */
export function compileGlShader(gl, type, source, label = 'shader') {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    const numberedSource = String(source || '')
      .split('\n')
      .map((line, i) => `${(i + 1).toString().padStart(3)}: ${line}`)
      .join('\n');
    throw new Error(`Shader compile error in "${label}":\n${log}\n\nSource:\n${numberedSource}`);
  }

  return shader;
}

/**
 * Introspect active attributes and uniforms on a linked WebGLProgram and attach
 * their locations to the program object (including `_attributes` / `_uniforms`).
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {WebGLProgram} program
 */
export function introspectGlProgram(gl, program) {
  const numAttribs = gl.getProgramParameter(program, gl.ACTIVE_ATTRIBUTES) || 0;
  program._attributes = {};
  for (let i = 0; i < numAttribs; i++) {
    const info = gl.getActiveAttrib(program, i);
    if (!info) continue;
    const location = gl.getAttribLocation(program, info.name);
    program._attributes[info.name] = { location, type: info.type, size: info.size };
    program[info.name] = location;
  }

  const numUniforms = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) || 0;
  program._uniforms = {};
  for (let i = 0; i < numUniforms; i++) {
    const info = gl.getActiveUniform(program, i);
    if (!info) continue;
    const baseName = info.name.replace(/\[0\]$/, '');
    const location = gl.getUniformLocation(program, info.name);
    program._uniforms[baseName] = { location, type: info.type, size: info.size };
    program[baseName] = location;
  }
}

/**
 * Compile and link a WebGL shader program from vertex and fragment sources.
 * Always detaches and deletes intermediate shader objects after linking.
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {string} vsSource
 * @param {string} fsSource
 * @param {{ label?: string, bindAttribs?: any, introspect?: boolean }} [options]
 * @param {string} [options.label='program']
 * @param {Array<[number, string]>|null} [options.bindAttribs=null]
 * @param {boolean} [options.introspect=false]
 * @returns {WebGLProgram}
 */
export function linkGlProgram(
  gl,
  vsSource,
  fsSource,
  { label = 'program', bindAttribs = null, introspect = false } = {}
) {
  const vertexShader = compileGlShader(gl, gl.VERTEX_SHADER, vsSource, `${label}.vert`);
  let fragmentShader = null;
  try {
    fragmentShader = compileGlShader(gl, gl.FRAGMENT_SHADER, fsSource, `${label}.frag`);
  } catch (err) {
    gl.deleteShader(vertexShader);
    throw err;
  }

  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);

  if (Array.isArray(bindAttribs) && typeof gl.bindAttribLocation === 'function') {
    for (const [index, name] of bindAttribs) {
      gl.bindAttribLocation(program, index, name);
    }
  }

  gl.linkProgram(program);
  const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
  const linkInfo = linked ? '' : gl.getProgramInfoLog(program);

  if (typeof gl.detachShader === 'function') {
    gl.detachShader(program, vertexShader);
    gl.detachShader(program, fragmentShader);
  }
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);

  if (!linked) {
    gl.deleteProgram(program);
    throw new Error(`Shader link error in "${label}": ${linkInfo}`);
  }

  if (introspect) {
    introspectGlProgram(gl, program);
  }

  return program;
}

/**
 * ShaderManager - Unified manager for GLSL and PXSL WebGL shader programs.
 * Accepts either a RenderManager (engine mode) or a raw WebGL context (standalone mode).
 */
export default class ShaderManager {
  /**
   * Creates an instance of ShaderManager.
   * @param {import('./RenderManager.js').default|WebGLRenderingContext|WebGL2RenderingContext} renderManagerOrGl
   */
  constructor(renderManagerOrGl) {
    if (renderManagerOrGl && typeof renderManagerOrGl.createProgram === 'function') {
      /** @type {import('./RenderManager.js').default|null} */
      this.renderManager = null;
      /** @type {import('../index.js').default|null} */
      this.engine = null;
      /** @type {WebGLRenderingContext|WebGL2RenderingContext} */
      this._gl = renderManagerOrGl;
    } else {
      /** @type {import('./RenderManager.js').default|null} */
      this.renderManager = renderManagerOrGl || null;
      /** @type {import('../index.js').default|null} */
      this.engine = renderManagerOrGl?.engine || null;
      /** @type {WebGLRenderingContext|WebGL2RenderingContext|null} */
      this._gl = null;
    }

    /** @type {WebGLProgram|null} */
    this.mainShaderProgram = null;
    /** @type {WebGLProgram|null} */
    this.particleShaderProgram = null;
    /** @type {Object.<string, WebGLProgram>} */
    this.effectPrograms = {};

    /** @type {Map<string, {name: string, vs: string, fs: string, timestamp: number, format: string}>} */
    this.cache = new Map();
    /** @type {Map<string, WebGLProgram>} */
    this.programs = new Map();
    /** @type {boolean} */
    this.debug = typeof process !== 'undefined' && process.env?.NODE_ENV === 'development';
  }

  /** @returns {WebGLRenderingContext|WebGL2RenderingContext|null} */
  get gl() {
    return this._gl || this.engine?.gl || null;
  }

  /**
   * Initializes the main shader program.
   * @param {Object} shaderSource - Shader source with vs and fs properties.
   * @returns {WebGLProgram} The initialized shader program.
   */
  initMainShader(shaderSource) {
    return initMainShaderForManager(this, shaderSource, linkGlProgram);
  }

  /**
   * Initializes the particle shader program.
   * @param {string} [vsSource] - Vertex shader source (optional, uses default if not provided).
   * @param {string} [fsSource] - Fragment shader source (optional, uses default if not provided).
   * @returns {WebGLProgram} The initialized particle shader program.
   */
  initParticleShader(vsSource = null, fsSource = null) {
    const gl = this.gl;
    const self = this.renderManager;

    // Use provided sources or get from renderManager
    if (!vsSource) vsSource = self?.particleVsSource || '';
    if (!fsSource) fsSource = self?.particleFsSource || '';

    const particleShaderProgram = linkGlProgram(gl, vsSource, fsSource, {
      label: 'particle',
      bindAttribs: [
        [0, 'aVertexPosition'],
        [1, 'aTextureCoord'],
        [2, 'aVertexNormal'],
      ],
    });

    // Get attribute locations
    particleShaderProgram.aVertexPosition = gl.getAttribLocation(
      particleShaderProgram,
      'aVertexPosition'
    );
    particleShaderProgram.aTextureCoord = gl.getAttribLocation(
      particleShaderProgram,
      'aTextureCoord'
    );
    particleShaderProgram.aInstancePosition = gl.getAttribLocation(
      particleShaderProgram,
      'aInstancePosition'
    );
    particleShaderProgram.aInstanceColor = gl.getAttribLocation(
      particleShaderProgram,
      'aInstanceColor'
    );
    particleShaderProgram.aInstanceSize = gl.getAttribLocation(
      particleShaderProgram,
      'aInstanceSize'
    );

    // Get uniform locations
    particleShaderProgram.pMatrixUniform = gl.getUniformLocation(
      particleShaderProgram,
      'uProjectionMatrix'
    );
    particleShaderProgram.mMatrixUniform = gl.getUniformLocation(
      particleShaderProgram,
      'uModelMatrix'
    );
    particleShaderProgram.vMatrixUniform = gl.getUniformLocation(
      particleShaderProgram,
      'uViewMatrix'
    );
    particleShaderProgram.scaleUniform = gl.getUniformLocation(particleShaderProgram, 'uScale');
    particleShaderProgram.particleColorUniform = gl.getUniformLocation(
      particleShaderProgram,
      'uParticleColor'
    );
    particleShaderProgram.alphaUniform = gl.getUniformLocation(particleShaderProgram, 'uAlpha');
    particleShaderProgram.instancedUniform = gl.getUniformLocation(
      particleShaderProgram,
      'uInstanced'
    );

    // Add setMatrixUniforms method
    particleShaderProgram.setMatrixUniforms = function ({
      color = null,
      scale = null,
      alpha = 1.0,
      instanced = false,
    }) {
      gl.useProgram(particleShaderProgram);
      gl.uniformMatrix4fv(this.pMatrixUniform, false, self.uProjMat);
      gl.uniformMatrix4fv(this.mMatrixUniform, false, self.uModelMat);
      gl.uniformMatrix4fv(this.vMatrixUniform, false, self.camera.uViewMat);
      gl.uniform1i(this.instancedUniform, instanced ? 1 : 0);
      gl.uniform3fv(this.scaleUniform, scale ? scale.toArray() : self.scale.toArray());
      gl.uniform3fv(this.particleColorUniform, color ? color : [1.0, 1.0, 1.0]);
      gl.uniform1f(this.alphaUniform, alpha);
    };

    // Store reference
    this.particleShaderProgram = particleShaderProgram;

    return particleShaderProgram;
  }

  /**
   * Initializes an effect shader program.
   * @param {Object} config - Effect shader configuration.
   * @param {string} config.id - Unique identifier.
   * @param {string} config.vs - Vertex shader source.
   * @param {string} config.fs - Fragment shader source.
   * @param {Function} config.init - Initialization function.
   * @returns {WebGLProgram} The initialized effect shader program.
   */
  initEffectShader(config) {
    const gl = this.gl;
    const { vs: vsSource, fs: fsSource, id, init } = config;

    const program = linkGlProgram(gl, vsSource, fsSource, {
      label: `effect:${id}`,
    });

    // Run initialization function if provided
    if (init && typeof init === 'function') {
      init.call(this.renderManager, program);
    }

    this.effectPrograms[id] = program;
    return program;
  }

  /**
   * Load shader from source code (auto-detects PXSL vs GLSL).
   * @param {string} name - Shader identifier.
   * @param {string|{vs: string, fs: string}} source - Shader source(s).
   * @returns {{name: string, vs: string, fs: string, timestamp: number, format: string}}
   */
  load(name, source) {
    if (this.cache.has(name)) {
      return this.cache.get(name);
    }

    let shader;
    if (typeof source === 'string') {
      if (PXSLTranspiler.isPXSL(source)) {
        shader = this.loadPXSL(name, source);
      } else {
        throw new Error(
          'ShaderManager: Single source must be PXSL format. Use {vs, fs} for separate GLSL.'
        );
      }
    } else if (source && source.vs && source.fs) {
      shader = this.loadGLSL(name, source.vs, source.fs);
    } else {
      throw new Error(`ShaderManager: Invalid source format for shader "${name}"`);
    }

    this.cache.set(name, shader);
    return shader;
  }

  /**
   * Load and transpile a PXSL shader.
   * @param {string} name
   * @param {string} source
   * @returns {{name: string, vs: string, fs: string, timestamp: number, format: string}}
   */
  loadPXSL(name, source) {
    try {
      const result = PXSLTranspiler.transpile(source);
      if (this.debug) {
        debug('ShaderManager', `Transpiled PXSL shader "${result.name || name}"`);
      }
      return {
        name: result.name || name,
        vs: result.vs,
        fs: result.fs,
        timestamp: Date.now(),
        format: 'pxsl',
      };
    } catch (error) {
      throw new Error(`PXSL Transpilation Error in "${name}": ${error.message}`);
    }
  }

  /**
   * Load GLSL shaders directly.
   * @param {string} name
   * @param {string} vs
   * @param {string} fs
   * @returns {{name: string, vs: string, fs: string, timestamp: number, format: string}}
   */
  loadGLSL(name, vs, fs) {
    return {
      name,
      vs,
      fs,
      timestamp: Date.now(),
      format: 'glsl',
    };
  }

  /**
   * Compile a cached shader into a WebGL program with introspection.
   * @param {string} name
   * @returns {WebGLProgram}
   */
  compile(name) {
    if (this.programs.has(name)) {
      return this.programs.get(name);
    }

    const shader = this.cache.get(name);
    if (!shader) {
      throw new Error(`ShaderManager: Shader "${name}" not loaded`);
    }

    const program = linkGlProgram(this.gl, shader.vs, shader.fs, {
      label: name,
      introspect: true,
    });
    this.programs.set(name, program);
    return program;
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

  /**
   * Load and compile a PXSL or GLSL shader in one step.
   * @param {string} name
   * @param {string|{vs: string, fs: string}} source
   * @returns {WebGLProgram}
   */
  loadAndCompile(name, source) {
    this.load(name, source);
    return this.compile(name);
  }

  /**
   * Get a compiled named shader program.
   * @param {string} name
   * @returns {WebGLProgram|null}
   */
  get(name) {
    return this.programs.get(name) || this.getProgram(name);
  }

  /**
   * Bind a shader program by name or handle.
   * @param {string|WebGLProgram} nameOrProgram
   */
  use(nameOrProgram) {
    const program = typeof nameOrProgram === 'string' ? this.get(nameOrProgram) : nameOrProgram;
    if (program && this.gl) {
      this.gl.useProgram(program);
    }
  }

  /**
   * Hot-reload a named shader program.
   * @param {string} name
   * @param {string|{vs: string, fs: string}} source
   * @returns {WebGLProgram}
   */
  reload(name, source) {
    const oldProgram = this.programs.get(name);
    if (oldProgram && this.gl) {
      this.gl.deleteProgram(oldProgram);
      this.programs.delete(name);
    }
    this.cache.delete(name);
    return this.loadAndCompile(name, source);
  }

  /**
   * Get cached shader source metadata.
   * @param {string} name
   * @returns {{name: string, vs: string, fs: string, timestamp: number, format: string}|null}
   */
  getSource(name) {
    return this.cache.get(name) || null;
  }

  /**
   * List all loaded shader names in the cache.
   * @returns {string[]}
   */
  list() {
    return Array.from(this.cache.keys());
  }

  /**
   * Clear all cached PXSL/GLSL shaders and programs.
   */
  clear() {
    const gl = this.gl;
    if (gl) {
      for (const program of this.programs.values()) {
        if (program) gl.deleteProgram(program);
      }
    }
    this.programs.clear();
    this.cache.clear();
  }

  /**
   * Gets a shader program by ID.
   * @param {string} id - Shader program ID.
   * @returns {WebGLProgram|null} The shader program or null.
   */
  getProgram(id) {
    if (id === 'main') return this.mainShaderProgram;
    if (id === 'particle') return this.particleShaderProgram;
    return this.effectPrograms[id] || this.programs.get(id) || null;
  }

  /**
   * Cleans up all shader programs.
   * @returns {void}
   */
  cleanup() {
    const gl = this.gl;
    if (gl) {
      if (this.mainShaderProgram) {
        if (this.mainShaderProgram.lightUbo) {
          disposeLightUboState(gl, this.mainShaderProgram.lightUbo);
          this.mainShaderProgram.lightUbo = null;
        }
        if (this.mainShaderProgram.frameUbo) {
          disposeFrameUboState(gl, this.mainShaderProgram.frameUbo);
          this.mainShaderProgram.frameUbo = null;
        }
        gl.deleteProgram(this.mainShaderProgram);
      }
      if (this.particleShaderProgram) {
        gl.deleteProgram(this.particleShaderProgram);
      }
      for (const program of Object.values(this.effectPrograms)) {
        if (program) gl.deleteProgram(program);
      }
    }
    this.mainShaderProgram = null;
    this.particleShaderProgram = null;
    this.effectPrograms = {};
    this.clear();
  }
}
