/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

// Absolute imports
import {
  create,
  create3,
  normalFromMat4,
  frustum,
  perspective,
  set,
} from '../../utils/math/matrix4.js';
import { Vector, degToRad } from '../../utils/math/vector.js';

/**
 * ShaderManager - Manages WebGL shader programs.
 * Extracted from RenderManager to improve separation of concerns.
 */
export default class ShaderManager {
  /**
   * Creates an instance of ShaderManager.
   * @param {import('./manager.js').default} renderManager - The render manager instance.
   */
  constructor(renderManager) {
    /** @type {import('./manager.js').default} */
    this.renderManager = renderManager;
    /** @type {import('../index.js').default} */
    this.engine = renderManager.engine;

    /** @type {WebGLProgram|null} */
    this.mainShaderProgram = null;
    /** @type {WebGLProgram|null} */
    this.particleShaderProgram = null;
    /** @type {Object.<string, WebGLProgram>} */
    this.effectPrograms = {};
  }

  /**
   * Initializes the main shader program.
   * @param {Object} shaderSource - Shader source with vs and fs properties.
   * @returns {WebGLProgram} The initialized shader program.
   */
  initMainShader(shaderSource) {
    const gl = this.engine.gl;
    const { vs: vsSource, fs: fsSource } = shaderSource;

    const vertexShader = this.renderManager.loadShader(gl.VERTEX_SHADER, vsSource);
    const fragmentShader = this.renderManager.loadShader(gl.FRAGMENT_SHADER, fsSource);
    const shaderProgram = gl.createProgram();
    gl.attachShader(shaderProgram, vertexShader);
    gl.attachShader(shaderProgram, fragmentShader);
    gl.bindAttribLocation(shaderProgram, 0, 'aVertexPosition');
    gl.bindAttribLocation(shaderProgram, 1, 'aTextureCoord');
    gl.linkProgram(shaderProgram);
    const linked = gl.getProgramParameter(shaderProgram, gl.LINK_STATUS);
    const linkInfo = linked ? '' : gl.getProgramInfoLog(shaderProgram);
    gl.detachShader(shaderProgram, vertexShader);
    gl.detachShader(shaderProgram, fragmentShader);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);

    if (!linked) {
      gl.deleteProgram(shaderProgram);
      throw new Error(`WebGL unable to initialize the shader program: ${linkInfo}`);
    }

    // Get attribute locations
    shaderProgram.aVertexNormal = gl.getAttribLocation(shaderProgram, 'aVertexNormal');
    shaderProgram.aVertexPosition = gl.getAttribLocation(shaderProgram, 'aVertexPosition');
    shaderProgram.aTextureCoord = gl.getAttribLocation(shaderProgram, 'aTextureCoord');
    shaderProgram.aVertexAO = gl.getAttribLocation(shaderProgram, 'aVertexAO');
    shaderProgram.aVertexEmissive = gl.getAttribLocation(shaderProgram, 'aVertexEmissive');

    // Safe constant defaults when a mesh omits optional attributes
    if (shaderProgram.aVertexNormal !== -1) gl.vertexAttrib3f(shaderProgram.aVertexNormal, 0, 0, 1);
    if (shaderProgram.aVertexAO !== -1) gl.vertexAttrib1f(shaderProgram.aVertexAO, 1.0);
    if (shaderProgram.aVertexEmissive !== -1) gl.vertexAttrib1f(shaderProgram.aVertexEmissive, 0.0);

    // Get uniform locations
    shaderProgram.uDiffuse = gl.getUniformLocation(shaderProgram, 'uDiffuse');
    shaderProgram.uSpecular = gl.getUniformLocation(shaderProgram, 'uSpecular');
    shaderProgram.uSpecularExponent = gl.getUniformLocation(shaderProgram, 'uSpecularExponent');
    shaderProgram.pMatrixUniform = gl.getUniformLocation(shaderProgram, 'uProjectionMatrix');
    shaderProgram.mMatrixUniform = gl.getUniformLocation(shaderProgram, 'uModelMatrix');
    shaderProgram.vMatrixUniform = gl.getUniformLocation(shaderProgram, 'uViewMatrix');
    shaderProgram.nMatrixUniform = gl.getUniformLocation(shaderProgram, 'uNormalMatrix');
    shaderProgram.samplerUniform = gl.getUniformLocation(shaderProgram, 'uSampler');
    shaderProgram.diffuseMapUniform = gl.getUniformLocation(shaderProgram, 'uDiffuseMap');

    shaderProgram.cameraPosition = gl.getUniformLocation(shaderProgram, `uCameraPosition`);

    shaderProgram.runTransition = gl.getUniformLocation(shaderProgram, 'runTransition');
    shaderProgram.useSampler = gl.getUniformLocation(shaderProgram, 'useSampler');
    shaderProgram.useDiffuse = gl.getUniformLocation(shaderProgram, 'useDiffuse');
    shaderProgram.isSelected = gl.getUniformLocation(shaderProgram, 'isSelected');
    shaderProgram.colorMultiplier = gl.getUniformLocation(shaderProgram, 'uColorMultiplier');
    shaderProgram.scale = gl.getUniformLocation(shaderProgram, 'u_scale');
    shaderProgram.id = gl.getUniformLocation(shaderProgram, 'u_id');

    // HD-2D / Atmosphere / Tactical uniforms
    shaderProgram.uAmbientColor = gl.getUniformLocation(shaderProgram, 'uAmbientColor');
    shaderProgram.uSunDirection = gl.getUniformLocation(shaderProgram, 'uSunDirection');
    shaderProgram.uSunColor = gl.getUniformLocation(shaderProgram, 'uSunColor');
    shaderProgram.uSunIntensity = gl.getUniformLocation(shaderProgram, 'uSunIntensity');
    shaderProgram.uSkyAmbient = gl.getUniformLocation(shaderProgram, 'uSkyAmbient');
    shaderProgram.uGroundAmbient = gl.getUniformLocation(shaderProgram, 'uGroundAmbient');
    shaderProgram.uCameraNear = gl.getUniformLocation(shaderProgram, 'uCameraNear');
    shaderProgram.uCameraFar = gl.getUniformLocation(shaderProgram, 'uCameraFar');
    shaderProgram.uFogEnabled = gl.getUniformLocation(shaderProgram, 'uFogEnabled');
    shaderProgram.uFogColor = gl.getUniformLocation(shaderProgram, 'uFogColor');
    shaderProgram.uFogNear = gl.getUniformLocation(shaderProgram, 'uFogNear');
    shaderProgram.uFogFar = gl.getUniformLocation(shaderProgram, 'uFogFar');
    shaderProgram.uFogHeightFalloff = gl.getUniformLocation(shaderProgram, 'uFogHeightFalloff');
    shaderProgram.uSilhouettePass = gl.getUniformLocation(shaderProgram, 'uSilhouettePass');
    shaderProgram.uSilhouetteColor = gl.getUniformLocation(shaderProgram, 'uSilhouetteColor');
    shaderProgram.uRimLightStrength = gl.getUniformLocation(shaderProgram, 'uRimLightStrength');
    shaderProgram.uRimLightColor = gl.getUniformLocation(shaderProgram, 'uRimLightColor');
    shaderProgram.uIsBillboard = gl.getUniformLocation(shaderProgram, 'uIsBillboard');
    shaderProgram.uUseTileOverlay = gl.getUniformLocation(shaderProgram, 'uUseTileOverlay');
    shaderProgram.uTileOverlayMap = gl.getUniformLocation(shaderProgram, 'uTileOverlayMap');
    shaderProgram.uZoneSize = gl.getUniformLocation(shaderProgram, 'uZoneSize');
    shaderProgram.uZoneBounds = gl.getUniformLocation(shaderProgram, 'uZoneBounds');
    shaderProgram.uTime = gl.getUniformLocation(shaderProgram, 'uTime');

    // Light uniforms
    shaderProgram.maxLights = 32; // Max number of lights supported by the shader
    shaderProgram.uLightCount = gl.getUniformLocation(shaderProgram, 'uLightCount');
    shaderProgram.uLights = [];
    for (let i = 0; i < shaderProgram.maxLights; i++) {
      shaderProgram.uLights[i] = {
        enabled: gl.getUniformLocation(shaderProgram, `uLights[${i}].enabled`),
        color: gl.getUniformLocation(shaderProgram, `uLights[${i}].color`),
        position: gl.getUniformLocation(shaderProgram, `uLights[${i}].position`),
        attenuation: gl.getUniformLocation(shaderProgram, `uLights[${i}].attenuation`),
        direction: gl.getUniformLocation(shaderProgram, `uLights[${i}].direction`),
        scatteringCoefficients: gl.getUniformLocation(
          shaderProgram,
          `uLights[${i}].scatteringCoefficients`
        ),
        density: gl.getUniformLocation(shaderProgram, `uLights[${i}].density`),
      };
    }

    // Add setMatrixUniforms method
    const self = this.renderManager;
    self.ambientColor = self.ambientColor || [0.68, 0.72, 0.82];
    self.atmosphere = self.atmosphere || {
      sunDirection: [0.45, -0.55, 0.72],
      sunColor: [1.0, 0.96, 0.88],
      sunIntensity: 0.45,
      skyAmbient: [0.68, 0.74, 0.86],
      groundAmbient: [0.36, 0.34, 0.42],
      rimLightStrength: 0.24,
      rimLightColor: [0.85, 0.9, 1.0],
      fogHeightFalloff: 0.0,
    };
    self.fogConfig = self.fogConfig || {
      enabled: false,
      color: [0.08, 0.06, 0.14],
      near: 22.0,
      far: 85.0,
    };

    shaderProgram.setMatrixUniforms = function ({
      id = null,
      scale = null,
      sampler = 1.0,
      isSelected = false,
      isBillboard = false,
      colorMultiplier = null,
    }) {
      // Ensure this program is active before setting uniforms
      gl.useProgram(shaderProgram);

      gl.uniformMatrix4fv(this.pMatrixUniform, false, self.uProjMat);
      gl.uniformMatrix4fv(this.mMatrixUniform, false, self.uModelMat);
      gl.uniformMatrix4fv(this.vMatrixUniform, false, self.camera.uViewMat);

      // Normal matrix (reuse pre-allocated scratch matrix to avoid per-draw allocations)
      if (!self.normalMatrix) {
        self.normalMatrix = create3();
      }
      normalFromMat4(self.normalMatrix, self.uModelMat);
      gl.uniformMatrix3fv(this.nMatrixUniform, false, self.normalMatrix);

      // Scale
      gl.uniform3fv(
        this.scale,
        scale
          ? typeof scale.toArray === 'function'
            ? scale.toArray()
            : scale
          : self.scale.toArray()
      );

      // Selection and color multiplier
      gl.uniform4fv(this.id, id ? id : [1.0, 0.0, 0.0, 0.0]); // Default to a non-zero ID if not provided
      gl.uniform1f(this.isSelected, isSelected ? 1.0 : 0.0);
      gl.uniform4fv(this.colorMultiplier, colorMultiplier ? colorMultiplier : [1.0, 1.0, 1.0, 1.0]);

      // Use sampler or materials?
      gl.uniform1f(this.useSampler, sampler);

      // Transition state
      gl.uniform1f(this.runTransition, self.transitionManager.isTransitioning ? 1.0 : 0.0);

      // Camera position for lighting calculations
      gl.uniform3fv(this.cameraPosition, self.camera.cameraPosition.toArray());

      // HD-2D Atmosphere, Fog, Silhouette, Rim, and Tile Overlay uniforms
      const atm = self.atmosphere || {};
      if (this.uAmbientColor) {
        gl.uniform3fv(
          this.uAmbientColor,
          self.ambientColor || atm.skyAmbient || [0.68, 0.72, 0.82]
        );
      }
      if (this.uSunDirection) {
        gl.uniform3fv(this.uSunDirection, atm.sunDirection || [0.45, -0.55, 0.72]);
      }
      if (this.uSunColor) {
        gl.uniform3fv(this.uSunColor, atm.sunColor || [1.0, 0.96, 0.88]);
      }
      if (this.uSunIntensity) {
        gl.uniform1f(this.uSunIntensity, atm.sunIntensity ?? 0.45);
      }
      if (this.uSkyAmbient) {
        gl.uniform3fv(this.uSkyAmbient, atm.skyAmbient || self.ambientColor || [0.68, 0.74, 0.86]);
      }
      if (this.uGroundAmbient) {
        gl.uniform3fv(this.uGroundAmbient, atm.groundAmbient || [0.36, 0.34, 0.42]);
      }
      if (this.uCameraNear) gl.uniform1f(this.uCameraNear, self.camera?.zNear ?? 0.5);
      if (this.uCameraFar) gl.uniform1f(this.uCameraFar, self.camera?.zFar ?? 160.0);
      if (this.uFogEnabled) {
        gl.uniform1f(this.uFogEnabled, self.fogEnabled || self.fogConfig?.enabled ? 1.0 : 0.0);
      }
      if (this.uFogColor) {
        gl.uniform3fv(this.uFogColor, self.fogColor || self.fogConfig?.color || [0.08, 0.06, 0.14]);
      }
      if (this.uFogNear) {
        gl.uniform1f(this.uFogNear, self.fogNear ?? self.fogConfig?.near ?? 22.0);
      }
      if (this.uFogFar) {
        gl.uniform1f(this.uFogFar, self.fogFar ?? self.fogConfig?.far ?? 85.0);
      }
      if (this.uFogHeightFalloff) {
        gl.uniform1f(this.uFogHeightFalloff, atm.fogHeightFalloff ?? 0.0);
      }
      if (this.uSilhouettePass) gl.uniform1f(this.uSilhouettePass, 0.0);
      if (this.uSilhouetteColor) {
        gl.uniform4fv(this.uSilhouetteColor, [0.22, 0.52, 0.95, 0.65]);
      }
      if (this.uRimLightStrength) {
        gl.uniform1f(this.uRimLightStrength, atm.rimLightStrength ?? 0.24);
      }
      if (this.uRimLightColor) {
        gl.uniform3fv(this.uRimLightColor, atm.rimLightColor || [0.85, 0.9, 1.0]);
      }
      if (this.uIsBillboard) {
        gl.uniform1f(this.uIsBillboard, isBillboard ? 1.0 : 0.0);
      }
      if (this.uUseTileOverlay) gl.uniform1f(this.uUseTileOverlay, 0.0);
      if (this.uTime) {
        const nowSec =
          typeof performance !== 'undefined' ? (performance.now() * 0.001) % 10000 : 0.0;
        gl.uniform1f(this.uTime, nowSec);
      }

      // Upload point lights once per engine frame instead of redundantly on every draw call
      const frame = self.engine?.frameCount ?? -1;
      if (frame < 0 || self._lightsUploadedFrame !== frame) {
        self._lightsUploadedFrame = frame;
        self.lightManager.setMatrixUniforms();
      }
    };

    // Attribute layout keys for vertex data
    const attrs = {
      aVertexPosition: 'position',
      aVertexNormal: 'normal',
      aTextureCoord: 'uv',
    };
    shaderProgram.applyAttributePointers = function (mesh) {
      const layout = mesh.vertexBuffer.layout;
      for (const attrName in attrs) {
        if (
          !Object.prototype.hasOwnProperty.call(attrs, attrName) ||
          shaderProgram[attrName] === -1
        ) {
          continue;
        }
        const layoutKey = attrs[attrName];
        if (shaderProgram[attrName] !== -1) {
          const attr = layout.attributeMap[layoutKey];
          gl.vertexAttribPointer(
            shaderProgram[attrName],
            attr.size,
            gl[attr.type],
            attr.normalized,
            attr.stride,
            attr.offset
          );
        }
      }
    };

    // Store reference
    this.mainShaderProgram = shaderProgram;

    return shaderProgram;
  }

  /**
   * Initializes the particle shader program.
   * @param {string} [vsSource] - Vertex shader source (optional, uses default if not provided).
   * @param {string} [fsSource] - Fragment shader source (optional, uses default if not provided).
   * @returns {WebGLProgram} The initialized particle shader program.
   */
  initParticleShader(vsSource = null, fsSource = null) {
    const gl = this.engine.gl;
    const self = this.renderManager;

    // Use provided sources or get from renderManager
    if (!vsSource) vsSource = self.particleVsSource || '';
    if (!fsSource) fsSource = self.particleFsSource || '';

    const vertexShader = self.loadShader(gl.VERTEX_SHADER, vsSource);
    const fragmentShader = self.loadShader(gl.FRAGMENT_SHADER, fsSource);
    const particleShaderProgram = gl.createProgram();
    gl.attachShader(particleShaderProgram, vertexShader);
    gl.attachShader(particleShaderProgram, fragmentShader);
    gl.bindAttribLocation(particleShaderProgram, 0, 'aVertexPosition');
    gl.bindAttribLocation(particleShaderProgram, 1, 'aTextureCoord');
    gl.linkProgram(particleShaderProgram);
    const linked = gl.getProgramParameter(particleShaderProgram, gl.LINK_STATUS);
    const linkInfo = linked ? '' : gl.getProgramInfoLog(particleShaderProgram);
    gl.detachShader(particleShaderProgram, vertexShader);
    gl.detachShader(particleShaderProgram, fragmentShader);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);

    if (!linked) {
      gl.deleteProgram(particleShaderProgram);
      throw new Error(`WebGL unable to initialize the particle shader program: ${linkInfo}`);
    }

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
    const gl = this.engine.gl;
    const { vs: vsSource, fs: fsSource, id, init } = config;

    const vertexShader = this.renderManager.loadShader(gl.VERTEX_SHADER, vsSource);
    const fragmentShader = this.renderManager.loadShader(gl.FRAGMENT_SHADER, fsSource);
    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
    const linkInfo = linked ? '' : gl.getProgramInfoLog(program);
    gl.detachShader(program, vertexShader);
    gl.detachShader(program, fragmentShader);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);

    if (!linked) {
      gl.deleteProgram(program);
      throw new Error(`WebGL unable to initialize effect shader "${id}": ${linkInfo}`);
    }

    // Run initialization function if provided
    if (init && typeof init === 'function') {
      init.call(this.renderManager, program);
    }

    this.effectPrograms[id] = program;
    return program;
  }

  /**
   * Gets a shader program by ID.
   * @param {string} id - Shader program ID.
   * @returns {WebGLProgram|null} The shader program or null.
   */
  getProgram(id) {
    if (id === 'main') return this.mainShaderProgram;
    if (id === 'particle') return this.particleShaderProgram;
    return this.effectPrograms[id] || null;
  }

  /**
   * Cleans up all shader programs.
   * @returns {void}
   */
  cleanup() {
    const gl = this.engine?.gl;
    if (!gl) {
      this.mainShaderProgram = null;
      this.particleShaderProgram = null;
      this.effectPrograms = {};
      return;
    }

    if (this.mainShaderProgram) {
      gl.deleteProgram(this.mainShaderProgram);
      this.mainShaderProgram = null;
    }

    if (this.particleShaderProgram) {
      gl.deleteProgram(this.particleShaderProgram);
      this.particleShaderProgram = null;
    }

    for (const program of Object.values(this.effectPrograms)) {
      if (program) gl.deleteProgram(program);
    }
    this.effectPrograms = {};
  }
}
