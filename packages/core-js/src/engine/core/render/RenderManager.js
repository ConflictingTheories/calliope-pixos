/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

// Absolute imports
import {
  create,
  create3,
  frustum,
  perspective,
  set,
  mul,
  invert,
} from '../../utils/math/matrix4.js';
import { Vector, degToRad } from '../../utils/math/vector.js';

import CameraManager from './CameraManager.js';
import LightManager from './LightManager.js';
import ShadowManager from './ShadowManager.js';
import SkyboxManager from './SkyboxManager.js';
import ParticleManager from './ParticleManager.js';
import CameraEffects from './CameraEffects.js';
import FrustumCuller from './FrustumCuller.js';
import { RenderStats } from './RenderStats.js';
import EffectManager from './EffectManager.js';
import DecalManager from './DecalManager.js';
import DebugOverlayRenderer from '../debug/DebugOverlayRenderer.js';
import TransitionManager from './TransitionManager.js';
import ShaderManager, { compileGlShader } from './ShaderManager.js';
import { createMachine } from '../stateMachine.js';
import {
  UnifiedWebGLRenderer,
  buildSpriteInstanceData,
  INSTANCED_SPRITE_QUAD,
} from './UnifiedWebGLRenderer.js';

// Shader imports
import particlesVs from '../../shaders/particles/vs.js';
import particlesFs from '../../shaders/particles/fs.js';
import pickerVs from '../../shaders/picker/vs.js';
import pickerFs from '../../shaders/picker/fs.js';
import pickerInit from '../../shaders/picker/init.js';
import shadowVs from '../../shaders/shadow/vs.js';
import shadowFs from '../../shaders/shadow/fs.js';
import shadowInit from '../../shaders/shadow/init.js';

/**
 * @typedef {object} ShaderSource
 * @property {string} vs - Vertex shader source code.
 * @property {string} fs - Fragment shader source code.
 */

/**
 * @typedef {object} EffectShaderConfig
 * @property {string} id - Unique identifier for the effect shader.
 * @property {string} vs - Vertex shader source code.
 * @property {string} fs - Fragment shader source code.
 * @property {function(RenderManager, WebGLProgram): WebGLProgram} init - Initialization function for the effect shader program.
 */

/**
 * @typedef {object} LightUniform
 * @property {WebGLUniformLocation|null} enabled - Whether the light is enabled.
 * @property {WebGLUniformLocation|null} color - Light color.
 * @property {WebGLUniformLocation|null} position - Light position.
 * @property {WebGLUniformLocation|null} attenuation - Light attenuation.
 * @property {WebGLUniformLocation|null} direction - Light direction.
 * @property {WebGLUniformLocation|null} scatteringCoefficients - Scattering coefficients.
 * @property {WebGLUniformLocation|null} density - Light density.
 */

/**
 * RenderManager - Manages all WebGL rendering operations, including shaders, cameras, lights,
 * and screen transitions. Acts as a central point for drawing the game world.
 */
export default class RenderManager {
  /**
   * Creates an instance of RenderManager.
   * @param {import('../index.js').default} engine - The main game engine instance.
   * @returns {RenderManager} The singleton instance.
   */
  constructor(engine) {
    /** @type {import('../index.js').default} */
    this.engine = engine;
    /** @type {boolean} */
    this.fullscreen = engine.fullscreen;

    // Matrices
    /** @type {Float32Array} */
    this.uProjMat = create();
    /** @type {Float32Array} */
    this.uModelMat = create();
    /** @type {Float32Array} */
    this.normalMatrix = create3();
    /** @type {Array<[Float32Array, Float32Array]>} */
    this.modelViewMatrixStack = [];
    /** @type {Array<[Float32Array, Float32Array]>} Recycled matrix pairs for zero-GC push/pop */
    this._matrixPool = [];
    /** @type {string|null} Cached projection parameter key */
    this._lastProjKey = null;

    // Properties
    /** @type {Vector} */
    this.scale = new Vector(1, 1, 1);
    /** @type {boolean} */
    this.initializedWebGl = false;

    // Explicit WebGL context lifecycle state machine.
    // uninitialized -> initialized -> contextLost <-> contextRestored -> disposed
    /** @type {import('../stateMachine.js').ReturnType<typeof createMachine>} */
    this.contextLifecycle = createMachine({
      initial: 'uninitialized',
      states: {
        uninitialized: {
          on: { INIT_OK: { target: 'initialized' } },
        },
        initialized: {
          on: {
            CONTEXT_LOST: { target: 'contextLost' },
            DISPOSE: { target: 'disposed' },
          },
        },
        contextLost: {
          on: {
            CONTEXT_RESTORED: { target: 'contextRestored' },
            DISPOSE: { target: 'disposed' },
          },
        },
        contextRestored: {
          entry: () => {
            // After context restore, all WebGL resources (shaders, FBOs,
            // textures, programs) are invalid and must be re-created.
            // Mark as uninitialized so the next init() call rebuilds them.
            this.initializedWebGl = false;
          },
          on: {
            INIT_OK: { target: 'initialized' },
            DISPOSE: { target: 'disposed' },
          },
        },
        disposed: {},
      },
    });

    // Effects
    /** @type {string[]} */
    this.effects = [];
    /** @type {Object.<string, WebGLProgram>} */
    this.effectPrograms = {};
    /** @type {WebGLFramebuffer|null} */
    this.framebuffer = null; // Framebuffer for off-screen rendering (e.g., picker)

    // Picker State - true when rendering for object picking
    /** @type {boolean} */
    this.isPickerPass = false;

    // Shadow Pass State - true when rendering directional shadow depth map
    /** @type {boolean} */
    this.isShadowPass = false;

    // Transition Manager
    /** @type {TransitionManager} */
    this.transitionManager = new TransitionManager(this);

    // Shader Manager
    /** @type {ShaderManager} */
    this.shaderManager = new ShaderManager(this);

    /** @type {{tilesDrawn: number, spritesDrawn: number, objectsDrawn: number}} */
    this.debug = {
      tilesDrawn: 0,
      spritesDrawn: 0,
      objectsDrawn: 0,
    };

    /** @type {RenderStats} Render resource instrumentation (P4-05). */
    this.stats = new RenderStats();

    // Camera
    /** @type {CameraManager} */
    this.cameraManager = new CameraManager(this);
    /** @type {import('./CameraManager.js').Camera} */
    this.camera = this.cameraManager.camera;
    this.camera.setCamera(); // Initialize camera view matrix for legacy compatibility

    // Initialize camera effects after camera is created
    this.cameraEffects = new CameraEffects(this.camera);

    // Lights
    /** @type {LightManager} */
    this.lightManager = new LightManager(this);

    // Directional Shadow Mapping
    /** @type {ShadowManager} */
    this.shadowManager = new ShadowManager(this);

    // Skybox
    /** @type {SkyboxManager} */
    this.skyboxManager = new SkyboxManager(this);

    // Particle system
    /** @type {ParticleManager} */
    this.particleManager = new ParticleManager(this);

    // Frustum culling for performance optimization
    /** @type {FrustumCuller} */
    this.frustumCuller = new FrustumCuller(this);

    // Camera effects already initialized above (line 142)

    // Particle shader program
    /** @type {WebGLProgram|null} */
    this.particleShaderProgram = null;

    /** @type {WebGLProgram|null} */
    this.shaderProgram = null; // The main shader program for rendering game objects

    // Effect Manager for post-processing
    /** @type {EffectManager} */
    this.effectManager = new EffectManager(this);

    // Ground / Surface Decal Manager
    /** @type {DecalManager} */
    this.decalManager = new DecalManager(this);

    // Pixel-art crisp / integer scaling configuration
    /** @type {{ integerScale: boolean, crispSampling: boolean, baseWidth: number, baseHeight: number, activeScale: number }} */
    this.pixelArtScaling = {
      integerScale: false,
      crispSampling: true,
      baseWidth: 640,
      baseHeight: 360,
      activeScale: 1,
    };

    // Shared 3D Debug & Editor Overlay Renderer
    /** @type {DebugOverlayRenderer} */
    this.debugOverlay = new DebugOverlayRenderer(this);

    // Unified WebGL Renderer — canonical 2.5HD instanced/VAO pipeline shared with Studio Editor.
    this.unifiedRenderer = new UnifiedWebGLRenderer();
  }

  /**
   * Initializes the rendering manager, setting up WebGL context, shaders, and projection.
   * @returns {void}
   */
  init = () => {
    /** @type {import('../index.js').SpritzGame} */
    const { spritz, gl } = this.engine;

    // Context loss/recovery instrumentation. GPU resources must be
    // re-created after a restore; the counters make silent losses visible.
    if (gl.canvas && typeof gl.canvas.addEventListener === 'function') {
      if (this._contextCanvas && this._onContextLost) {
        this._contextCanvas.removeEventListener('webglcontextlost', this._onContextLost);
      }
      if (this._contextCanvas && this._onContextRestored) {
        this._contextCanvas.removeEventListener('webglcontextrestored', this._onContextRestored);
      }
      this._contextCanvas = gl.canvas;
      this._onContextLost = e => {
        e.preventDefault();
        this.stats.trackContextLost();
        this.contextLifecycle.send({ type: 'CONTEXT_LOST' });
      };
      this._onContextRestored = () => {
        this.stats.trackContextRestored();
        this.contextLifecycle.send({ type: 'CONTEXT_RESTORED' });
        this.rehydrateContext();
      };
      gl.canvas.addEventListener('webglcontextlost', this._onContextLost);
      gl.canvas.addEventListener('webglcontextrestored', this._onContextRestored);
    }

    // Configure GL (dark viewport background matching engine default)
    gl.clearColor(0.04, 0.04, 0.07, 1.0);
    gl.clearDepth(1.0);
    gl.enable(gl.DEPTH_TEST); // Enable depth testing
    gl.depthFunc(gl.LEQUAL); // Near things obscure far things

    this.framebuffer = gl.createFramebuffer();

    // Initialize Optimized Picker FBO (1x1 pixel for efficient picking)
    this._initPickerFBO();

    // Store particle shader sources for ShaderManager
    this.particleVsSource = particlesVs();
    this.particleFsSource = particlesFs();

    // Initialize Main Shader Program
    this.shaderProgram = this.shaderManager.initMainShader(spritz.shaders);

    // Initialize Particle Shader Program
    this.particleShaderProgram = this.shaderManager.initParticleShader(
      this.particleVsSource,
      this.particleFsSource
    );

    // Initialize picker shader (special shader which allows for picking objects on screen)
    this.effectPrograms['picker'] = this.shaderManager.initEffectShader({
      id: 'picker',
      vs: pickerVs(),
      fs: pickerFs(),
      init: pickerInit,
    });

    // Initialize shadow depth shader for directional shadow mapping
    this.effectPrograms['shadow'] = this.shaderManager.initEffectShader({
      id: 'shadow',
      vs: shadowVs(),
      fs: shadowFs(),
      init: shadowInit,
    });

    // Initialize Effects via ShaderManager
    if (spritz.effects) {
      spritz.effectPrograms = spritz.effectPrograms || {};
      for (let i in spritz.effects) {
        try {
          spritz.effectPrograms[i] = this.initShaderEffects(spritz.effects[i]);
        } catch (e) {
          console.error(`Failed to initialize effect "${i}":`, e);
        }
      }
    }

    // Initialize Projection Matrix
    this.initProjection();

    // Initialize skybox
    this.skyboxManager.init();

    // Initialize shadow map depth FBO
    this.shadowManager.init();

    // Initialize effect manager
    this.effectManager.init();

    // Attach the canonical unified WebGL2 instanced/VAO renderer to this live GL context
    // and shader program so RenderManager, ZoneRenderer, and Studio share one VAO pipeline.
    if (this.unifiedRenderer) {
      this.unifiedRenderer.gl = gl;
      this.unifiedRenderer.canvas = gl.canvas || null;
      this.unifiedRenderer.state.program = this.shaderProgram;
    }

    this.initializedWebGl = true;
    this.contextLifecycle.send({ type: 'INIT_OK' });
  };

  /**
   * Initializes the optimized 1x1 pixel picker framebuffer.
   * This FBO is used for efficient object picking by rendering only a narrow
   * frustum around the mouse cursor to a tiny buffer.
   * @private
   * @returns {void}
   */
  _initPickerFBO = () => {
    const { gl } = this.engine;

    // Create the picker framebuffer
    this.pickerFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickerFBO);

    // Create color texture for picker (1x1 pixel RGBA)
    this.pickerTexture = gl.createTexture();
    this.stats.trackTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.pickerTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.pickerTexture,
      0
    );

    // Create depth renderbuffer for picker (1x1 pixel)
    this.pickerDepthBuffer = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.pickerDepthBuffer);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, 1, 1);
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.RENDERBUFFER,
      this.pickerDepthBuffer
    );

    // Check framebuffer is complete
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      console.warn('Picker FBO is not complete:', status);
    }

    // Unbind
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  };

  /**
   * Loads and compiles a WebGL shader from source.
   * Delegates to the canonical `compileGlShader` helper in ShaderManager.
   * @param {number} type - The type of shader (e.g., `gl.VERTEX_SHADER` or `gl.FRAGMENT_SHADER`).
   * @param {string} source - The GLSL source code for the shader.
   * @returns {WebGLShader} The compiled shader.
   * @throws {Error} If the shader fails to compile.
   */
  loadShader = (type, source) => {
    return compileGlShader(this.engine.gl, type, source);
  };

  /**
   * Initializes the main shader program used for rendering game objects.
   * Delegates to ShaderManager for actual implementation.
   * @param {ShaderSource} shaders - An object containing vertex and fragment shader source.
   * @returns {WebGLProgram} The initialized shader program.
   * @throws {Error} If the shader program fails to link.
   */
  initShaderProgram = ({ vs: vsSource, fs: fsSource }) => {
    if (this.shaderManager) {
      this.shaderProgram = this.shaderManager.initMainShader({ vs: vsSource, fs: fsSource });
      this.stats.trackProgram();
      return this.shaderProgram;
    }
    throw new Error('ShaderManager not initialized');
  };

  /**
   * Initializes the particle shader program for optimized particle rendering.
   * Delegates to ShaderManager for actual implementation.
   * @returns {WebGLProgram} The initialized particle shader program.
   * @throws {Error} If the particle shader program fails to link.
   */
  initParticleShaderProgram = () => {
    if (this.shaderManager) {
      const vsSource = this.particleVsSource || particlesVs();
      const fsSource = this.particleFsSource || particlesFs();
      this.particleShaderProgram = this.shaderManager.initParticleShader(vsSource, fsSource);
      this.stats.trackProgram();
      return this.particleShaderProgram;
    }
    throw new Error('ShaderManager not initialized');
  };

  /**
   * Updates particles. Call from engine loop with timestamp.
   * @param {number} timestamp - The current timestamp.
   * @returns {void}
   */
  updateParticles = timestamp => {
    if (this.particleManager && typeof this.particleManager.update === 'function') {
      this.particleManager.update(timestamp);
    }
    if (this.decalManager && typeof this.decalManager.update === 'function') {
      this.decalManager.update(timestamp);
    }
  };

  /**
   * Renders particles. Should be called after main scene draw or where appropriate.
   * @returns {void}
   */
  renderParticles = () => {
    if (this.particleManager && typeof this.particleManager.render === 'function') {
      this.particleManager.render();
    }
  };

  /**
   * Resets all vertex attribute arrays to a clean state.
   * This should be called when switching between different shader programs
   * to prevent WebGL errors from enabled but unbound attributes.
   * @returns {void}
   */
  resetVertexAttribArrays = () => {
    /** @type {WebGL2RenderingContext} */
    const { gl } = this.engine;
    // Disable a reasonable number of attrib arrays (most shaders use < 8)
    for (let i = 0; i < 8; i++) {
      gl.disableVertexAttribArray(i);
    }
  };

  /**
   * Activates the main shader program for rendering.
   * Sets the program as current and binds the default framebuffer.
   * @returns {void}
   */
  activateShaderProgram = () => {
    /** @type {WebGL2RenderingContext} */
    const { gl } = this.engine;

    // Clear alternate pass flags - back to normal rendering
    this.isPickerPass = false;
    this.isShadowPass = false;

    // Reset vertex attrib state before switching shader
    this.resetVertexAttribArrays();

    gl.useProgram(this.shaderProgram);
    const targetFBO = this.effectManager ? this.effectManager.getTargetFBO() : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFBO);
    gl.clearColor(0.04, 0.04, 0.07, 1.0);
    this.initProjection(); // Re-initialize projection in case canvas size changed
  };

  /**
   * Begins the directional shadow map depth pass.
   * @returns {boolean} True if shadow pass is active and scene geometry should be drawn.
   */
  beginShadowPass = () => {
    return this.shadowManager ? this.shadowManager.beginShadowPass() : false;
  };

  /**
   * Ends the directional shadow map depth pass and restores default framebuffer/viewport.
   * @returns {void}
   */
  endShadowPass = () => {
    this.shadowManager?.endShadowPass?.();
  };

  /**
   * Activates the picker shader program for object selection.
   * Renders objects with unique color IDs for picking.
   * @returns {void}
   */
  activatePickerShaderProgram = () => {
    /** @type {WebGL2RenderingContext} */
    const { gl } = this.engine;

    // Set picker pass flag - objects will check this to use picker uniforms only
    this.isPickerPass = true;

    this.resetVertexAttribArrays();
    gl.useProgram(this.effectPrograms['picker']);

    // Use the optimized 1x1 pixel FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickerFBO);

    // Clear the FBO (both color and depth)
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Setup 1x1 pixel frustum projection
    this.initProjection(); // Reset base state
    this.applyPixelFrustum();
  };

  /**
   * Activates a specific shader effect program.
   * @param {string} id - The ID of the effect program to activate.
   * @returns {void}
   */
  activateShaderEffectProgram = id => {
    /** @type {WebGL2RenderingContext} */
    const { gl } = this.engine;
    gl.useProgram(this.getEffectProgram(id));
  };

  /**
   * Initializes a shader effect program.
   * Delegates to ShaderManager for actual implementation.
   * @param {EffectShaderConfig} config - Configuration object for the effect shader.
   * @returns {WebGLProgram} The initialized effect shader program.
   * @throws {Error} If the shader effect program fails to link.
   */
  initShaderEffects = ({ vs: vsSource, fs: fsSource, id, init }) => {
    if (!this.shaderManager) {
      throw new Error('ShaderManager not initialized');
    }
    const program = this.shaderManager.initEffectShader({ vs: vsSource, fs: fsSource, id, init });
    this.stats.trackProgram();
    this.effectPrograms[id] = program;
    if (!this.effects.includes(id)) {
      this.effects.push(id);
    }
    return program;
  };

  /**
   * Sets up the projection matrix based on the camera's field of view and canvas aspect ratio.
   * Configures the WebGL viewport and depth/blend states.
   * @returns {void}
   */
  initProjection = () => {
    /** @type {WebGL2RenderingContext} */
    const { gl } = this.engine;
    const fieldOfView = degToRad(this.camera.fov);
    const viewW = Math.max(1, gl.canvas.clientWidth || gl.canvas.width || 1);
    const viewH = Math.max(1, gl.canvas.clientHeight || gl.canvas.height || 1);
    const aspect = viewW / viewH;
    const zNear = this.camera.zNear ?? 0.1;
    const zFar = this.camera.zFar ?? 100.0;

    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.BLEND);
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);

    if (!this.camera.uViewMat) {
      this.camera.uViewMat = create();
    }
    const projKey = `${viewW}:${viewH}:${this.camera.fov}:${zNear}:${zFar}`;
    if (this._lastProjKey !== projKey || !this.uProjMat) {
      this.uProjMat = perspective(fieldOfView, aspect, zNear, zFar);
      // PixoSpritz uses a Z-up world with top-down screen-Y orientation; inverting clip Y
      // aligns tile/sprite projection with the 2D HUD and picker coordinates.
      this.uProjMat[5] *= -1;
      this._lastProjKey = projKey;
    }
  };

  /**
   * Enables back-face culling.
   * @returns {void}
   */
  enableCulling = () => {
    /** @type {WebGL2RenderingContext} */
    const { gl } = this.engine;
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
  };

  /**
   * Disables back-face culling.
   * @returns {void}
   */
  disableCulling = () => {
    /** @type {WebGL2RenderingContext} */
    const { gl } = this.engine;
    gl.disable(gl.CULL_FACE);
  };

  /**
   * Enables blending.
   * @returns {void}
   */
  enableBlending = () => {
    /** @type {WebGL2RenderingContext} */
    const { gl } = this.engine;
    gl.enable(gl.BLEND);
  };

  /**
   * Disables blending.
   * @returns {void}
   */
  disableBlending = () => {
    /** @type {WebGL2RenderingContext} */
    const { gl } = this.engine;
    gl.disable(gl.BLEND);
  };

  /**
   * Clears the color and depth buffers of the WebGL canvas.
   * @returns {void}
   */
  clearScreen = () => {
    /** @type {WebGL2RenderingContext} */
    const { gl } = this.engine;
    this.stats.trackClear();
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  };

  /**
   * Applies a 1x1 pixel frustum for optimized object picking.
   * Narrows the view to a single pixel under the mouse cursor while matching
   * the Y-inverted clip space used by {@link initProjection}.
   * @returns {void}
   */
  applyPixelFrustum = () => {
    /** @type {WebGL2RenderingContext} */
    const { gl } = this.engine;
    const zNear = this.camera.zNear ?? 0.1;
    const zFar = this.camera.zFar ?? 100.0;

    const canvasW = Math.max(1, gl.canvas.width || gl.canvas.clientWidth || 1);
    const canvasH = Math.max(1, gl.canvas.height || gl.canvas.clientHeight || 1);
    const clientW = Math.max(1, gl.canvas.clientWidth || canvasW);
    const clientH = Math.max(1, gl.canvas.clientHeight || canvasH);
    const aspect = clientW / clientH;
    const top = Math.tan(degToRad(this.camera.fov) * 0.5) * zNear;
    const bottom = -top;
    const left = aspect * bottom;
    const right = aspect * top;
    const width = Math.abs(right - left);
    const height = Math.abs(top - bottom);

    // Use canvas mouse position (already scaled to gl.canvas buffer pixels).
    const mousePos = this.engine.inputManager?.mouse?.position;
    const rawPixelX = mousePos && Number.isFinite(mousePos.x) ? mousePos.x : 0;
    const rawPixelY = mousePos && Number.isFinite(mousePos.y) ? mousePos.y : 0;
    const pixelX = Math.max(0, Math.min(canvasW - 1, rawPixelX));
    const pixelY = Math.max(0, Math.min(canvasH - 1, rawPixelY));

    // Match initProjection()'s clip-Y flip (top of DOM canvas maps to bottom=-top pre-flip).
    const subLeft = left + (pixelX * width) / canvasW;
    const subBottom = bottom + (pixelY * height) / canvasH;
    const subWidth = width / canvasW;
    const subHeight = height / canvasH;

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, 1, 1); // Set viewport to 1x1 pixel

    this._lastProjKey = null;
    this.uProjMat = frustum(
      subLeft,
      subLeft + subWidth,
      subBottom,
      subBottom + subHeight,
      zNear,
      zFar
    );
    this.uProjMat[5] *= -1; // Apply the same Y-axis inversion as in initProjection
    this.uProjMat[9] *= -1;
  };

  /**
   * Toggles fullscreen mode for the game canvas.
   * @returns {void}
   */
  toggleFullscreen = () => {
    if (!this.fullscreen) {
      try {
        const target = this.engine.canvas?.parentElement;
        target?.requestFullscreen?.();
        this.fullscreen = Boolean(target);
      } catch (e) {
        if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'development') {
          console.warn('Failed to enter fullscreen:', e);
        }
      }
    } else {
      try {
        document.exitFullscreen();
      } catch (e) {
        if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'development') {
          console.warn('Failed to exit fullscreen:', e);
        }
      }
      this.fullscreen = false;
    }
  };

  /**
   * Pushes the current model and view matrices onto a stack.
   * Useful for hierarchical transformations where a parent's transformation needs to be temporarily saved before applying child transformations.
   * @returns {void}
   */
  mvPushMatrix = () => {
    const pair = this._matrixPool.pop() || [create(), create()];
    set(this.uModelMat, pair[0]);
    set(this.camera.uViewMat, pair[1]);
    this.modelViewMatrixStack.push(pair);
  };

  /**
   * Pops the last saved model and view matrices from the stack and applies them.
   * Restores the transformation state to a previous point.
   * @throws {Error} If the matrix stack is empty.
   * @returns {void}
   */
  mvPopMatrix = () => {
    if (this.modelViewMatrixStack.length === 0) {
      throw new Error('Invalid popMatrix! Matrix stack is empty.');
    }
    const pair = this.modelViewMatrixStack.pop();
    set(pair[0], this.uModelMat);
    set(pair[1], this.camera.uViewMat);
    if (this._matrixPool.length < 32) {
      this._matrixPool.push(pair);
    }
  };

  /**
   * Creates a new WebGL buffer.
   * @param {number[]} contents - The data to put into the buffer.
   * @param {number} type - The buffer usage type (e.g., `gl.STATIC_DRAW`, `gl.DYNAMIC_DRAW`).
   * @param {number} itemSize - The number of components per item (e.g., 3 for vec3, 2 for vec2).
   * @returns {WebGLBuffer} The created WebGL buffer.
   */
  createBuffer = (contents, type, itemSize) => {
    /** @type {WebGL2RenderingContext} */
    let { gl } = this.engine;
    /** @type {WebGLBuffer} */
    let buf = gl.createBuffer();
    this.stats.trackBuffer();
    buf.itemSize = itemSize;
    // Fast path: callers passing a Float32Array skip the per-call copy.
    const data = contents instanceof Float32Array ? contents : new Float32Array(contents);
    buf.numItems = data.length / itemSize;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, type);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    return buf;
  };

  /**
   * Updates the data in an existing WebGL buffer.
   * @param {WebGLBuffer} buffer - The buffer to update.
   * @param {number[]} contents - The new data to put into the buffer.
   * @returns {void}
   */
  updateBuffer = (buffer, contents) => {
    /** @type {WebGL2RenderingContext} */
    let { gl } = this.engine;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferSubData(
      gl.ARRAY_BUFFER,
      0,
      contents instanceof Float32Array ? contents : new Float32Array(contents)
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  };

  /**
   * Binds a WebGL buffer to an attribute location.
   * @param {WebGLBuffer} buffer - The buffer to bind.
   * @param {number} attribute - The attribute location to bind the buffer to.
   * @returns {void}
   */
  bindBuffer = (buffer, attribute) => {
    /** @type {WebGL2RenderingContext} */
    let { gl } = this.engine;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(attribute);
    gl.vertexAttribPointer(attribute, buffer.itemSize, gl.FLOAT, false, 0, 0);
  };

  /**
   * Binds a static terrain chunk's buffers via a cached WebGL2 VAO (or falls back to
   * direct buffer binding for animated/WebGL1 chunks). Returns true if a VAO was bound.
   * @param {Record<string, any>} chunk
   * @param {Record<string, any>} shaderProgram
   * @param {{ hasNorm?: boolean, hasAO?: boolean, hasEm?: boolean }} [flags]
   * @returns {boolean}
   */
  bindChunkVao = (chunk, shaderProgram, { hasNorm = false, hasAO = false, hasEm = false } = {}) => {
    const gl = this.engine?.gl;
    if (!gl || !chunk) return false;
    const canUseVao =
      typeof gl.createVertexArray === 'function' &&
      typeof gl.bindVertexArray === 'function' &&
      !chunk.animated;
    const bindAttrs = () => {
      this.bindBuffer(chunk.vPos, shaderProgram.aVertexPosition);
      this.bindBuffer(chunk.vTex, shaderProgram.aTextureCoord);
      if (chunk.vNorm && hasNorm) this.bindBuffer(chunk.vNorm, shaderProgram.aVertexNormal);
      if (chunk.vAO && hasAO) this.bindBuffer(chunk.vAO, shaderProgram.aVertexAO);
      if (chunk.vEmissive && hasEm) this.bindBuffer(chunk.vEmissive, shaderProgram.aVertexEmissive);
    };
    if (!canUseVao) {
      bindAttrs();
      return false;
    }
    const key = `${shaderProgram.aVertexPosition}:${shaderProgram.aTextureCoord}:${hasNorm ? shaderProgram.aVertexNormal : -1}:${hasAO ? shaderProgram.aVertexAO : -1}:${hasEm ? shaderProgram.aVertexEmissive : -1}`;
    if (!chunk._vaoCache) chunk._vaoCache = new Map();
    let vao = chunk._vaoCache.get(key);
    if (!vao) {
      vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      bindAttrs();
      chunk._vaoCache.set(key, vao);
    } else {
      gl.bindVertexArray(vao);
    }
    return true;
  };

  /**
   * Builds the CPU-side instance data for a batched sprite draw. The GL
   * resources are shared and persistent (see `drawSpriteBatch`), so creating a
   * batch never touches the GPU.
   * @param {Array<{ x?: number, y?: number, z?: number, scale?: number, rotate?: number, cx?: number, cz?: number, w?: number, h?: number, uLeft?: number, uRight?: number, vBottom?: number, vTop?: number }>} instances
   * @returns {{ transformData: Float32Array, uvData: Float32Array, instanceCount: number, vertexCount: number }|null}
   */
  createSpriteBatch = instances => {
    if (!this.engine?.gl) return null;
    const { transformData, uvData, instanceCount } = buildSpriteInstanceData(instances);
    return { transformData, uvData, instanceCount, vertexCount: 6 };
  };

  /**
   * Ensures the shared instanced sprite VAO/buffers exist with at least the
   * requested instance capacity. One VAO is reused by every batch in a frame.
   * @param {number} needed - Required instance capacity.
   * @returns {{ vao: WebGLVertexArrayObject, quadBuffer: WebGLBuffer, transformBuffer: WebGLBuffer, uvBuffer: WebGLBuffer, capacity: number }|null}
   */
  ensureSpriteBatchResources = needed => {
    const gl = this.engine?.gl;
    const program = this.shaderProgram;
    if (!gl || !program || typeof gl.createVertexArray !== 'function') return null;

    if (this._spriteBatch && this._spriteBatch.capacity >= needed) return this._spriteBatch;

    this.disposeSpriteBatchResources?.();

    const capacity = Math.max(16, 1 << Math.ceil(Math.log2(Math.max(1, needed))));
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, INSTANCED_SPRITE_QUAD, gl.STATIC_DRAW);
    const posLoc = program.aVertexPosition;
    if (posLoc >= 0) {
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 3, gl.FLOAT, false, 12, 0);
    }

    const transformBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, transformBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, capacity * 16 * 4, gl.DYNAMIC_DRAW);
    const baseLoc = program.aInstanceMatrix;
    for (let col = 0; col < 4; col += 1) {
      const loc = baseLoc >= 0 ? baseLoc + col : -1;
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 64, col * 16);
        gl.vertexAttribDivisor(loc, 1);
      }
    }

    const uvBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, capacity * 4 * 4, gl.DYNAMIC_DRAW);
    const uvLoc = program.aInstanceUV;
    if (uvLoc >= 0) {
      gl.enableVertexAttribArray(uvLoc);
      gl.vertexAttribPointer(uvLoc, 4, gl.FLOAT, false, 16, 0);
      gl.vertexAttribDivisor(uvLoc, 1);
    }

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    this._spriteBatch = { vao, quadBuffer, transformBuffer, uvBuffer, capacity };
    return this._spriteBatch;
  };

  /**
   * Releases the shared instanced sprite VAO/buffers.
   * @returns {void}
   */
  disposeSpriteBatchResources = () => {
    const gl = this.engine?.gl;
    const res = this._spriteBatch;
    this._spriteBatch = null;
    if (!gl || !res) return;
    if (typeof gl.deleteVertexArray === 'function' && res.vao) gl.deleteVertexArray(res.vao);
    if (typeof gl.deleteBuffer === 'function') {
      if (res.quadBuffer) gl.deleteBuffer(res.quadBuffer);
      if (res.transformBuffer) gl.deleteBuffer(res.transformBuffer);
      if (res.uvBuffer) gl.deleteBuffer(res.uvBuffer);
    }
  };

  /**
   * Draws a sprite batch built by `createSpriteBatch` with one shared uniform
   * setup, one texture bind, and two instanced draw calls (main + occluded
   * silhouette). Leaves no instancing state behind.
   * @param {{ transformData: Float32Array, uvData: Float32Array, instanceCount: number, vertexCount?: number }|null} batch
   * @param {object|null} [texture] - Texture to bind for the whole batch.
   * @returns {boolean} Whether the batch was drawn.
   */
  drawSpriteBatch = (batch, texture = null) => {
    const gl = this.engine?.gl;
    const program = this.shaderProgram;
    if (
      !gl ||
      !program ||
      !batch ||
      !batch.instanceCount ||
      typeof gl.drawArraysInstanced !== 'function' ||
      !(program.aInstanceMatrix >= 0)
    ) {
      return false;
    }

    const res = this.ensureSpriteBatchResources(batch.instanceCount);
    if (!res) return false;

    texture?.attach?.();

    // Full shared uniform state once per batch (also uploads lights/shadows
    // once per frame). Per-instance transforms come from the instanced attributes.
    program.setMatrixUniforms({
      id: [0, 0, 0, 1],
      isSelected: false,
      sampler: 1.0,
      colorMultiplier: [1, 1, 1, 1],
    });
    if (program.uUseInstancing) gl.uniform1f(program.uUseInstancing, 1.0);

    gl.bindVertexArray(res.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, res.transformBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.transformData);
    gl.bindBuffer(gl.ARRAY_BUFFER, res.uvBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.uvData);

    const vertexCount = batch.vertexCount || 6;
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, vertexCount, batch.instanceCount);

    // Match the per-sprite occluded-silhouette pass.
    if (program.uSilhouettePass) {
      gl.uniform1f(program.uSilhouettePass, 1.0);
      gl.depthFunc(gl.GREATER);
      gl.depthMask(false);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, vertexCount, batch.instanceCount);
      gl.uniform1f(program.uSilhouettePass, 0.0);
      gl.depthMask(true);
      gl.depthFunc(gl.LEQUAL);
    }

    gl.bindVertexArray(null);
    if (program.uUseInstancing) gl.uniform1f(program.uUseInstancing, 0.0);
    return true;
  };

  /**
   * Begins a custom screen transition. Delegates to TransitionManager.
   * @param {{effect?: string, direction?: 'out'|'in', duration?: number}} params - Transition parameters.
   * @returns {Promise<void>} Resolves when the transition has completed.
   */
  startTransition = (params = {}) => {
    return this.transitionManager.start(params);
  };

  /**
   * Updates an in-progress transition. Delegates to TransitionManager.
   * @returns {void}
   */
  updateTransition = () => {
    this.transitionManager.update();
  };

  /**
   * Renders the skybox using an inverse view-rotation projection matrix mapped
   * from world Z-up to skybox Y-up coordinates so the sky orbits with camera yaw/pitch.
   * @returns {void}
   */
  renderSkybox = () => {
    if (!this.engine.spritz.loaded) return;
    let matrix = this.uProjMat;
    if (this.camera?.uViewMat && this.uProjMat) {
      const vm = this.camera.uViewMat;
      const viewRot = this._skyboxViewRot || (this._skyboxViewRot = new Float32Array(16));
      viewRot[0] = vm[0];
      viewRot[1] = vm[1];
      viewRot[2] = vm[2];
      viewRot[3] = 0;
      viewRot[4] = vm[4];
      viewRot[5] = vm[5];
      viewRot[6] = vm[6];
      viewRot[7] = 0;
      viewRot[8] = vm[8];
      viewRot[9] = vm[9];
      viewRot[10] = vm[10];
      viewRot[11] = 0;
      viewRot[12] = 0;
      viewRot[13] = 0;
      viewRot[14] = 0;
      viewRot[15] = 1;
      const vpInv = invert(mul(this.uProjMat, viewRot));
      // Column-major basis swap: world (X, Y, Z) -> skybox (X, Z, -Y)
      const zUpToYUp =
        this._skyboxZUpToYUp ||
        (this._skyboxZUpToYUp = new Float32Array([
          1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1,
        ]));
      matrix = mul(zUpToYUp, vpInv);
    }
    this.skyboxManager.renderSkybox(matrix);
  };

  /**
   * Handles canvas resize events. Updates projection matrix and viewport.
   * @param {number} width - The new canvas width.
   * @param {number} height - The new canvas height.
   * @returns {void}
   */
  handleResize = (width, height) => {
    /** @type {WebGL2RenderingContext} */
    const { gl } = this.engine;
    const safeW = Math.max(1, Math.floor(width || 1));
    const safeH = Math.max(1, Math.floor(height || 1));

    // Update viewport
    gl.viewport(0, 0, safeW, safeH);

    // Recalculate projection matrix with new aspect ratio
    const fieldOfView = degToRad(this.camera.fov);
    const aspect = safeW / safeH;
    const zNear = this.camera.zNear ?? 0.1;
    const zFar = this.camera.zFar ?? 100.0;

    this.uProjMat = perspective(fieldOfView, aspect, zNear, zFar);
    // Maintain Y-flip for coordinate system compatibility
    this.uProjMat[5] *= -1;
    this._lastProjKey = `${safeW}:${safeH}:${this.camera.fov}:${zNear}:${zFar}`;

    // Update effect manager
    this.effectManager.handleResize(safeW, safeH);
  };

  /**
   * Convenience helper to emit particles from scripts or cutscenes.
   * Resolves named presets via ParticleManager.preset() before emitting.
   * @param {object} [opts={}]
   */
  emitParticles = (opts = {}) => {
    if (!this.particleManager || typeof this.particleManager.emit !== 'function') return;
    const pos = opts.position || [opts.x || 0, opts.y || 0, opts.z || 0];
    const presetCfg =
      opts.preset && typeof this.particleManager.preset === 'function'
        ? this.particleManager.preset(opts.preset) || {}
        : {};
    this.particleManager.emit(pos, { ...presetCfg, ...opts });
  };

  /**
   * Configures the WebGL2 HDR / MSAA / Dual-Kawase post-processing pipeline.
   * @param {object} [opts={}] - Pipeline configuration overrides.
   * @returns {object|null}
   */
  configurePostPipeline = (opts = {}) => {
    return this.effectManager?.configurePipeline?.(opts) || null;
  };

  /**
   * Returns a diagnostic snapshot of the post-processing pipeline capabilities.
   * @returns {object|null}
   */
  getPostPipelineStatus = () => {
    return this.effectManager?.getPipelineStatus?.() || null;
  };

  /**
   * Configures crisp pixel-art integer scaling and canvas sampling behavior.
   * @param {{ integerScale?: boolean, crispSampling?: boolean, baseWidth?: number, baseHeight?: number }} [opts={}]
   * @returns {{ integerScale: boolean, crispSampling: boolean, baseWidth: number, baseHeight: number, activeScale: number }}
   */
  setPixelArtScaling = (opts = {}) => {
    if (typeof opts.integerScale === 'boolean') {
      this.pixelArtScaling.integerScale = opts.integerScale;
    }
    if (typeof opts.crispSampling === 'boolean') {
      this.pixelArtScaling.crispSampling = opts.crispSampling;
    }
    if (Number.isFinite(Number(opts.baseWidth)) && Number(opts.baseWidth) > 0) {
      this.pixelArtScaling.baseWidth = Math.trunc(Number(opts.baseWidth));
    }
    if (Number.isFinite(Number(opts.baseHeight)) && Number(opts.baseHeight) > 0) {
      this.pixelArtScaling.baseHeight = Math.trunc(Number(opts.baseHeight));
    }
    const canvas = this.engine?.gl?.canvas;
    if (canvas) {
      if (canvas.style) {
        canvas.style.imageRendering = this.pixelArtScaling.crispSampling ? 'pixelated' : 'auto';
      }
      if (this.pixelArtScaling.integerScale) {
        const availW =
          canvas.parentElement?.clientWidth ||
          canvas.clientWidth ||
          canvas.width ||
          this.pixelArtScaling.baseWidth;
        const availH =
          canvas.parentElement?.clientHeight ||
          canvas.clientHeight ||
          canvas.height ||
          this.pixelArtScaling.baseHeight;
        const scale = Math.max(
          1,
          Math.floor(
            Math.min(
              availW / this.pixelArtScaling.baseWidth,
              availH / this.pixelArtScaling.baseHeight
            )
          )
        );
        this.pixelArtScaling.activeScale = scale;
      } else {
        this.pixelArtScaling.activeScale = 1;
      }
    }
    return { ...this.pixelArtScaling };
  };

  /**
   * Returns the current pixel-art scaling configuration snapshot.
   * @returns {{ integerScale: boolean, crispSampling: boolean, baseWidth: number, baseHeight: number, activeScale: number }}
   */
  getPixelArtScaling = () => ({ ...this.pixelArtScaling });

  /**
   * Configures runtime 3D debug overlays (grid, height heatmap, triggers, lights).
   * @param {object} [opts={}]
   * @returns {object|null}
   */
  setDebugOverlayOptions = (opts = {}) => {
    return this.debugOverlay?.configure?.(opts) || null;
  };

  /**
   * Renders queued runtime 3D debug primitives and optional zone gizmos.
   * @param {object|null} [zone=null]
   * @returns {number}
   */
  renderDebugOverlays = (zone = null) => {
    return this.debugOverlay?.render?.(zone) || 0;
  };

  /**
   * Internal pass for beginning a scene render (for post-processing).
   */
  beginScene = () => {
    this.effectManager.beginScene();
  };

  /**
   * Internal pass for ending a scene render (for post-processing).
   * @param {number} timestamp - Current timestamp.
   */
  endScene = timestamp => {
    this.effectManager.endScene(timestamp);
  };

  /**
   * Resets debug counters at the start of a new frame. Should be invoked by the engine's render loop before any drawing takes place.
   * @returns {void}
   */
  resetDebugCounters = () => {
    if (this.debug) {
      this.debug.tilesDrawn = 0;
      this.debug.spritesDrawn = 0;
      this.debug.objectsDrawn = 0;
    }
  };

  /**
   * Snapshot of render resource counters. Safe to call every frame
   * for the dev HUD; the returned object is a copy.
   * @returns {object} stats snapshot including per-frame debug counters
   */
  getStats = () => ({
    ...this.stats.snapshot(),
    tilesDrawn: this.debug?.tilesDrawn ?? 0,
    spritesDrawn: this.debug?.spritesDrawn ?? 0,
    objectsDrawn: this.debug?.objectsDrawn ?? 0,
  });

  /**
   * Resets per-frame counters. Call once per frame alongside resetDebugCounters.
   * @returns {void}
   */
  resetFrameStats = () => {
    this.stats.resetFrame();
  };

  /**
   * Records a frame duration (ms) into the rolling frame-budget profiler.
   * @param {number} frameTimeMs
   */
  recordFrameTime = frameTimeMs => {
    this.stats.recordFrame(frameTimeMs);
  };

  /**
   * Returns combined render counters and rolling 60-frame budget profiler metrics.
   * @returns {object}
   */
  getPerformanceReport = () => ({
    ...this.getStats(),
    frameBudget: this.stats.getFrameBudgetReport(),
  });

  /**
   * Eagerly compiles/warms named post-processing effect shaders during load screens
   * to prevent first-frame shader-compilation hitches.
   * @param {string[]} [effectNames=['bloom', 'vignette', 'colorGrade', 'focalShift']]
   * @returns {string[]} List of precached effect names.
   */
  precacheShaders = (effectNames = ['bloom', 'vignette', 'colorGrade', 'focalShift']) => {
    const em = this.effectManager;
    if (!em || typeof em.getEffectProgram !== 'function') return [];
    const warmed = [];
    for (const name of effectNames) {
      if (!name) continue;
      try {
        if (em.getEffectProgram(String(name))) {
          warmed.push(String(name));
        }
      } catch {
        // Ignore unavailable effect shader in headless/partial contexts
      }
    }
    return warmed;
  };

  /**
   * Effect-program cache lookup with hit/miss instrumentation.
   * @param {string} id - program id
   * @returns {WebGLProgram|undefined}
   */
  getEffectProgram = id => {
    const program = this.effectPrograms[id];
    if (program) this.stats.trackCacheHit();
    else this.stats.trackCacheMiss();
    return program;
  };

  /**
   * Re-initializes WebGL shaders/FBOs and re-uploads textures, chunk VAOs/VBOs,
   * and sprite buffers after a `webglcontextrestored` event so the scene never
   * remains black-screened after a GPU reset or mobile tab suspension.
   * @returns {{ ok: boolean, texturesRehydrated: number, zonesRebuilt: number }}
   */
  rehydrateContext = () => {
    const gl = this.engine?.gl;
    if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) {
      return { ok: false, texturesRehydrated: 0, zonesRebuilt: 0 };
    }

    if (this.transitionManager) {
      this.transitionManager.transitionGL = {};
    }
    this.effectPrograms = {};
    this.init();

    let texturesRehydrated = 0;
    const seenTextures = new Set();
    const tryRehydrateTex = tex => {
      if (!tex || seenTextures.has(tex)) return;
      seenTextures.add(tex);
      if (typeof tex.rehydrate === 'function' && tex.rehydrate()) {
        texturesRehydrated++;
      }
    };

    const rmCache = this.engine?.resourceManager?.textureCache;
    if (rmCache && typeof rmCache.values === 'function') {
      for (const tex of rmCache.values()) tryRehydrateTex(tex);
    }
    const speeches = this.engine?.resourceManager?.speeches;
    if (speeches && typeof speeches === 'object') {
      for (const sp of Object.values(speeches)) {
        if (typeof sp?.rehydrate === 'function') sp.rehydrate();
      }
    }

    let zonesRebuilt = 0;
    const world = this.engine?.spritz?.world;
    const zones = new Set(world?.zoneList || []);
    if (world?.currentZone) zones.add(world.currentZone);

    for (const zone of zones) {
      if (!zone) continue;
      if (zone.tileset?.texture) tryRehydrateTex(zone.tileset.texture);
      if (Array.isArray(zone.chunks)) {
        for (const chunk of zone.chunks) {
          if (chunk?._vaoCache) chunk._vaoCache.clear();
        }
      }
      if (typeof zone.rebuildMeshes === 'function') {
        zone.rebuildMeshes();
        zonesRebuilt++;
      } else if (typeof zone.buildChunks === 'function') {
        zone.buildChunks();
        zonesRebuilt++;
      }
      for (const sp of zone.spriteList || []) {
        if (sp?._vaoCache) sp._vaoCache.clear();
        tryRehydrateTex(sp?.texture);
      }
    }

    this.engine?._callbackManager?.emit?.('renderer:context-restored', {
      texturesRehydrated,
      zonesRebuilt,
    });
    return { ok: true, texturesRehydrated, zonesRebuilt };
  };

  /**
   * Releases all GPU framebuffers, textures, buffers, and programs owned by RenderManager.
   * @returns {void}
   */
  dispose = () => {
    const gl = this.engine?.gl;
    if (this._contextCanvas) {
      if (this._onContextLost) {
        this._contextCanvas.removeEventListener('webglcontextlost', this._onContextLost);
      }
      if (this._onContextRestored) {
        this._contextCanvas.removeEventListener('webglcontextrestored', this._onContextRestored);
      }
    }
    this._contextCanvas = null;
    this._onContextLost = null;
    this._onContextRestored = null;

    this.particleManager?.dispose?.();
    this.decalManager?.dispose?.();
    this.disposeSpriteBatchResources();
    this.effectManager?.dispose?.();
    this.debugOverlay?.dispose?.();
    this.skyboxManager?.dispose?.();
    this.cameraManager?.dispose?.();
    this.shaderManager?.cleanup?.();
    this.transitionManager?.dispose?.();
    if (this.unifiedRenderer) {
      this.unifiedRenderer.state.program = null;
      this.unifiedRenderer.gl = null;
      this.unifiedRenderer.canvas = null;
    }
    this.lightManager?.dispose?.();
    this.shadowManager?.dispose?.();
    if (gl) {
      if (this.framebuffer) gl.deleteFramebuffer(this.framebuffer);
      if (this.pickerFBO) gl.deleteFramebuffer(this.pickerFBO);
      if (this.pickerTexture) gl.deleteTexture(this.pickerTexture);
      if (this.pickerDepthBuffer) gl.deleteRenderbuffer(this.pickerDepthBuffer);
    }
    this.framebuffer = null;
    this.pickerFBO = null;
    this.pickerTexture = null;
    this.pickerDepthBuffer = null;
    this.shaderProgram = null;
    this.particleShaderProgram = null;
    this.effectPrograms = {};
    this.initializedWebGl = false;
    this.contextLifecycle?.send?.({ type: 'DISPOSE' });
  };
}
