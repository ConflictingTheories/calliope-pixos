/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { fetchSkyboxShaderFiles } from './shaders.js';
import { PXSLTranspiler } from '../../shaders/pxsl/index.js';
import { debugWarn } from '../../utils/debugLogger.js';

const SKYBOX_IDENTITY_MAT4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const DEFAULT_SKYBOX_TINT = new Float32Array([1.0, 1.0, 1.0]);

export const SKYBOX_PRESETS = Object.freeze([
  {
    id: 'cosmic',
    value: 'cosmic',
    label: 'Cosmic',
    description: 'Starfield nebula with drifting auroras.',
    bg: 'linear-gradient(#171347, #552d83 58%, #e98b92)',
  },
  {
    id: 'morning',
    value: 'morning',
    label: 'Morning',
    description: 'Soft blue dawn with warm horizon glow.',
    bg: 'linear-gradient(#75bde8, #f2d7a2 70%, #80a96b)',
  },
  {
    id: 'sky',
    value: 'sky',
    label: 'Clear Sky',
    description: 'Bright daytime gradient with cloud wisps.',
    bg: 'linear-gradient(#2678c8, #8fd1f1 68%, #c6e8d3)',
  },
  {
    id: 'sunset',
    value: 'sunset',
    label: 'Sunset',
    description: 'Violet-orange dusk banding.',
    bg: 'linear-gradient(#531f71, #e96859 58%, #ffd48b)',
  },
  {
    id: 'matrix',
    value: 'matrix',
    label: 'Matrix',
    description: 'Digital code rain void.',
    bg: 'repeating-linear-gradient(0deg, #020b07, #020b07 9px, #0b4830 10px)',
  },
  {
    id: 'neon',
    value: 'neon',
    label: 'Neon',
    description: 'Cyberpunk magenta/cyan gradient.',
    bg: 'linear-gradient(135deg, #1e064c, #db168d 48%, #08d9ed)',
  },
]);

/**
 * Applies map-declared skybox shader and uniform parameters (`skyboxShader`,
 * string or object `skybox`, and `skyboxParams`) to a SkyboxManager instance.
 * @param {SkyboxManager|null|undefined} skyboxManager
 * @param {object|null|undefined} zoneData
 * @returns {Promise<void>}
 */
export async function applyZoneSkybox(skyboxManager, zoneData) {
  if (!zoneData || !skyboxManager) return;
  const rawSkybox = zoneData.skybox;
  const skyboxObj =
    rawSkybox && typeof rawSkybox === 'object' && !Array.isArray(rawSkybox) ? rawSkybox : null;
  const skyboxTexture = zoneData.skyboxTexture || skyboxObj?.texture || null;
  const skyboxId =
    zoneData.skyboxShader ||
    (typeof rawSkybox === 'string' ? rawSkybox : null) ||
    skyboxObj?.shader ||
    skyboxObj?.preset ||
    skyboxObj?.id ||
    null;
  const mergedParams = {
    ...(skyboxObj
      ? Object.fromEntries(
          Object.entries(skyboxObj).filter(
            ([k]) => k !== 'shader' && k !== 'preset' && k !== 'id' && k !== 'texture'
          )
        )
      : {}),
    ...(zoneData.skyboxParams && typeof zoneData.skyboxParams === 'object'
      ? zoneData.skyboxParams
      : {}),
  };
  if (!skyboxTexture && !skyboxId && Object.keys(mergedParams).length === 0) return;
  try {
    if (skyboxTexture && skyboxManager.setSkyboxTexture) {
      await skyboxManager.setSkyboxTexture(skyboxTexture);
    } else if (skyboxId && skyboxManager.setSkyboxShader) {
      await skyboxManager.setSkyboxShader(skyboxId);
    }
    if (Object.keys(mergedParams).length > 0 && skyboxManager.setSkyboxParams) {
      skyboxManager.setSkyboxParams(mergedParams);
    }
  } catch (e) {
    debugWarn('SkyboxManager', 'zone skyboxShader load failed', e);
  }
}

/**
 * SkyboxManager - Manages skybox rendering, including shader switching and cubemap setup.
 */
export default class SkyboxManager {
  /**
   * Reads a text asset from the active cartridge zip by path.
   * @param {string} path
   * @returns {Promise<string|null>}
   */
  async _readZipText(path) {
    const zip = this.engine?.spritz?.zip;
    if (!zip || !path) return null;
    const clean = String(path).replace(/^\/+/, '');
    let entry = null;
    if (typeof zip.find === 'function') {
      entry = zip.find(clean);
    }
    if (!entry && zip.root) {
      const parts = clean.split('/').filter(Boolean);
      let node = zip.root;
      for (const part of parts) {
        node = node?.children?.find(c => c.name === part) || null;
        if (!node) break;
      }
      entry = node;
    }
    if (!entry) return null;
    if (typeof entry.getText === 'function') return entry.getText();
    if (typeof entry.async === 'function') return entry.async('string');
    if (entry.data?.getData && typeof entry.data.getData === 'function') {
      return new Promise((resolve, reject) => {
        entry.data.getData({ getData: () => {} }, resolve, reject);
      });
    }
    return null;
  }

  /**
   * Applies a custom panoramic/equirectangular 2D texture from the cartridge zip.
   * @param {string} textureSrc
   * @returns {Promise<void>}
   */
  async setSkyboxTexture(textureSrc) {
    if (!this.engine?.gl || !textureSrc) return;
    this.gl = this.engine.gl;
    const loaded = await this.engine.resourceManager?.loadTextureFromZip?.(
      textureSrc,
      this.engine.spritz?.zip
    );
    if (!loaded) return;
    this.texture = loaded;
    this.activeTexture = String(textureSrc);
    this.activeShader = 'texture';
    const attach = () => {
      const nextProgram = this.createTextureSkyboxProgram();
      if (this.shaderProgram && this.shaderProgram !== nextProgram) {
        this.gl?.deleteProgram(this.shaderProgram);
      }
      this.shaderProgram = nextProgram;
    };
    if (typeof loaded.runWhenLoaded === 'function') loaded.runWhenLoaded(attach);
    else attach();
  }

  /**
   * Compiles and activates a custom PXSL skybox shader from source text.
   * @param {string} pxslSource
   * @param {string} [label='custom']
   */
  setCustomSkyboxPxsl(pxslSource, label = 'custom') {
    if (!this.engine?.gl || !pxslSource) return;
    this.gl = this.engine.gl;
    const { vs, fs } = PXSLTranspiler.transpile(pxslSource);
    if (!vs || !fs) {
      throw new Error('Custom skybox PXSL shader requires both @vertex and @fragment stages.');
    }
    const nextProgram = this.initSkyboxShaderProgram(vs, fs);
    if (this.shaderProgram && this.shaderProgram !== nextProgram) {
      this.gl.deleteProgram(this.shaderProgram);
    }
    this.texture = null;
    this.activeTexture = null;
    this.shaderProgram = nextProgram;
    this.activeShader = String(label || 'custom');
  }

  /**
   * Changes the active skybox shader at runtime.
   * Supports built-in presets ('cosmic', 'sunset', 'morning', 'sky', 'matrix', 'neon')
   * as well as custom cartridge PXSL shaders ('shaders/my_sky.pxsl').
   * @param {string} shaderName
   * @returns {Promise<void>}
   */
  async setSkyboxShader(shaderName) {
    if (!this.engine?.gl) return;
    this.gl = this.engine.gl;
    const name = String(shaderName || 'cosmic');
    if (/\.pxsl$/i.test(name)) {
      const pxslSource = await this._readZipText(name);
      if (pxslSource) {
        this.setCustomSkyboxPxsl(pxslSource, name);
        return;
      }
      debugWarn(
        'SkyboxManager',
        `Custom skybox shader not found in package: ${name}; falling back to cosmic`
      );
    }
    // Use static imports via fetchSkyboxShaderFiles
    const [vs, fs] = fetchSkyboxShaderFiles(name);
    const nextProgram = this.initSkyboxShaderProgram(vs, fs);
    if (this.shaderProgram && this.shaderProgram !== nextProgram) {
      this.gl.deleteProgram(this.shaderProgram);
    }
    this.texture = null;
    this.activeTexture = null;
    this.shaderProgram = nextProgram;
    this.activeShader = name;
  }

  /**
   * Lists the built-in skybox shader presets available to the editor & runtime.
   * @returns {{id: string, value: string, label: string, description: string, bg: string}[]}
   */
  static listSkyboxPresets() {
    return SKYBOX_PRESETS.map(p => ({ ...p }));
  }

  /**
   * Sets runtime uniform parameters for the active skybox shader (if it declares
   * them). Accepts numeric, vec2/vec3 tuples, or vec4 color arrays keyed by the
   * bare uniform name (`timeScale`, `tint`). Unknown uniforms are ignored.
   * @param {Record<string, number|number[]>} params
   */
  setSkyboxParams(params = {}) {
    if (!params || typeof params !== 'object') return;
    this.skyboxParams = { ...(this.skyboxParams || {}), ...params };
    if (params.timeScale !== undefined) {
      const parsed = Number(params.timeScale);
      if (Number.isFinite(parsed)) {
        this.timeScale = Math.max(0, parsed);
      }
    }
  }

  /**
   * Applies the accumulated `skyboxParams` to the active program each frame.
   * @param {WebGLProgram} program
   */
  _applySkyboxParams(program) {
    const gl = this.gl;
    if (!gl || !program || !this.skyboxParams) return;
    if (!program.__skyboxParamLocs) {
      program.__skyboxParamLocs = new Map();
    }
    const cache = program.__skyboxParamLocs;
    for (const [key, raw] of Object.entries(this.skyboxParams)) {
      if (key === 'timeScale') continue;
      let loc;
      if (cache.has(key)) {
        loc = cache.get(key);
      } else {
        loc = gl.getUniformLocation(program, `u${key.charAt(0).toUpperCase()}${key.slice(1)}`);
        cache.set(key, loc);
      }
      if (!loc && loc !== 0) continue;
      if (Array.isArray(raw)) {
        if (raw.length === 2) gl.uniform2fv(loc, raw);
        else if (raw.length === 3) gl.uniform3fv(loc, raw);
        else if (raw.length === 4) gl.uniform4fv(loc, raw);
      } else if (typeof raw === 'number') {
        gl.uniform1f(loc, raw);
      }
    }
  }

  /**
   * Creates an instance of SkyboxManager.
   * @param {RenderManager} renderManager - The render manager instance.
   * @returns {SkyboxManager} The skybox manager instance.
   */
  constructor(renderManager) {
    if (
      !SkyboxManager.instance ||
      (renderManager && SkyboxManager.instance.renderManager !== renderManager)
    ) {
      /** @type {RenderManager} */
      this.renderManager = renderManager;
      /** @type {GLEngine} */
      this.engine = renderManager.engine;
      SkyboxManager.instance = this;
      return this;
    }

    return SkyboxManager.instance;
  }

  /**
   * Initializes the skybox with optional texture and shader.
   * @param {string|null} textureSrc - The texture source (loaded from bundle zip).
   * @param {string} shaderName - The shader name.
   * @param {number[]} centre - The skybox center [x, y, z].
   * @returns {Promise<void>}
   */
  async init(textureSrc = null, shaderName = 'cosmic', centre = [0.0, 0.0, 0.0]) {
    if (!this.engine.gl) return;
    this.gl = this.engine.gl;

    if (textureSrc) {
      // Load custom texture from bundle zip and apply to skybox
      this.texture = await this.engine.resourceManager.loadTextureFromZip(
        textureSrc,
        this.engine.spritz.zip
      );
      if (this.texture) {
        this.texture.runWhenLoaded(() => {
          const nextProgram = this.createTextureSkyboxProgram();
          if (this.shaderProgram && this.shaderProgram !== nextProgram) {
            this.gl?.deleteProgram(this.shaderProgram);
          }
          this.shaderProgram = nextProgram;
        });
      }
    } else {
      // default - cosmic (via static imports)
      const [vsCosmic, fsCosmic] = fetchSkyboxShaderFiles(shaderName);
      const nextProgram = this.initSkyboxShaderProgram(vsCosmic, fsCosmic);
      if (this.shaderProgram && this.shaderProgram !== nextProgram) {
        this.gl?.deleteProgram(this.shaderProgram);
      }
      this.shaderProgram = nextProgram;
    }

    // Create cubemap and geometry buffer for skybox (delete prior handles on re-init)
    if (this.cubeMap) {
      this.gl.deleteTexture(this.cubeMap);
      this.cubeMap = null;
    }
    if (this.buffer) {
      this.gl.deleteBuffer(this.buffer);
      this.buffer = null;
    }
    this.cubeMap = this.createDefaultCubeMap();
    this.skyboxCenter = centre;
    this.buffer = this.createSkyboxBuffer();
    this.initialized = true;
  }

  /**
   * Creates a clean atmospheric gradient fallback cubemap (zenith, horizon, ground)
   * when no custom cubemap texture faces are supplied.
   * @returns {WebGLTexture} The cubemap texture.
   */
  createDefaultCubeMap() {
    const gl = this.gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
    // Atmospheric twilight palette instead of debug RGB faces
    const faceInfos = [
      { target: gl.TEXTURE_CUBE_MAP_POSITIVE_X, color: [30, 41, 59, 255] },
      { target: gl.TEXTURE_CUBE_MAP_NEGATIVE_X, color: [30, 41, 59, 255] },
      { target: gl.TEXTURE_CUBE_MAP_POSITIVE_Y, color: [15, 23, 42, 255] },
      { target: gl.TEXTURE_CUBE_MAP_NEGATIVE_Y, color: [10, 14, 26, 255] },
      { target: gl.TEXTURE_CUBE_MAP_POSITIVE_Z, color: [35, 48, 70, 255] },
      { target: gl.TEXTURE_CUBE_MAP_NEGATIVE_Z, color: [26, 36, 54, 255] },
    ];
    faceInfos.forEach(faceInfo => {
      const { target, color } = faceInfo;
      const data = new Uint8Array(color);
      gl.texImage2D(target, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    });
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  /**
   * Uploads 6 cubemap face images ({ posX, negX, posY, negY, posZ, negZ }) to the active cubemap texture.
   * @param {Object<string, TexImageSource>} faces
   * @returns {WebGLTexture|null}
   */
  loadCubeMapFaces(faces) {
    if (!this.gl || !faces) return null;
    const gl = this.gl;
    const texture = this.cubeMap || gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
    const map = [
      [gl.TEXTURE_CUBE_MAP_POSITIVE_X, faces.posX],
      [gl.TEXTURE_CUBE_MAP_NEGATIVE_X, faces.negX],
      [gl.TEXTURE_CUBE_MAP_POSITIVE_Y, faces.posY],
      [gl.TEXTURE_CUBE_MAP_NEGATIVE_Y, faces.negY],
      [gl.TEXTURE_CUBE_MAP_POSITIVE_Z, faces.posZ],
      [gl.TEXTURE_CUBE_MAP_NEGATIVE_Z, faces.negZ],
    ];
    for (const [target, img] of map) {
      if (img) {
        gl.texImage2D(target, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      }
    }
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.cubeMap = texture;
    return texture;
  }

  /**
   * Creates a fullscreen clip-space quad for shader-driven skybox ray casting.
   * @returns {WebGLBuffer} The vertex buffer.
   */
  createSkyboxBuffer() {
    this.vertices = [-1.0, -1.0, 1.0, 1.0, -1.0, 1.0, -1.0, 1.0, 1.0, 1.0, 1.0, 1.0];

    this.numVertices = this.vertices.length / 3;

    const buffer = this.gl.createBuffer();
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, buffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(this.vertices), this.gl.STATIC_DRAW);
    return buffer;
  }

  /**
   * Initializes the skybox shader program.
   * @param {string} vsSource - The vertex shader source.
   * @param {string} fsSource - The fragment shader source.
   * @returns {WebGLProgram} The shader program.
   */
  initSkyboxShaderProgram(vsSource, fsSource) {
    const { gl } = this.engine;

    // Load and compile the shaders from the provided source code.
    const vertexShader = this.loadShader(gl.VERTEX_SHADER, vsSource);
    const fragmentShader = this.loadShader(gl.FRAGMENT_SHADER, fsSource);
    let shaderProgram = gl.createProgram();

    // Attach the vertex and fragment shaders to the shader program.
    gl.attachShader(shaderProgram, vertexShader);
    gl.attachShader(shaderProgram, fragmentShader);

    // Link the shader program together.
    gl.linkProgram(shaderProgram);
    const linked = gl.getProgramParameter(shaderProgram, gl.LINK_STATUS);
    gl.detachShader(shaderProgram, vertexShader);
    gl.detachShader(shaderProgram, fragmentShader);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);

    // Check if the shader program was successfully linked.
    if (!linked) {
      const info = gl.getProgramInfoLog(shaderProgram);
      gl.deleteProgram(shaderProgram);
      throw new Error(`WebGL unable to initialize the skybox shader program: ${info}`);
    }

    // Support both built-in skybox 'aPosition' and PXSL 'aVertexPosition' / 'aTextureCoord'.
    const posLoc = gl.getAttribLocation(shaderProgram, 'aPosition');
    shaderProgram.aPosition =
      posLoc >= 0 ? posLoc : gl.getAttribLocation(shaderProgram, 'aVertexPosition');
    shaderProgram.aTextureCoord = gl.getAttribLocation(shaderProgram, 'aTextureCoord');

    // Cache the uniform locations for various uniforms used in the shaders.
    shaderProgram.pMatrixUniform = gl.getUniformLocation(shaderProgram, 'uProjectionMatrix');
    shaderProgram.uModelMatrix = gl.getUniformLocation(shaderProgram, 'uModelMatrix');
    shaderProgram.uViewMatrix = gl.getUniformLocation(shaderProgram, 'uViewMatrix');
    shaderProgram.uSkybox = gl.getUniformLocation(shaderProgram, 'uSkybox');
    shaderProgram.uViewDirectionProjectionInverse = gl.getUniformLocation(
      shaderProgram,
      'uViewDirectionProjectionInverse'
    );
    shaderProgram.uTime = gl.getUniformLocation(shaderProgram, 'uTime');
    shaderProgram.uResolution = gl.getUniformLocation(shaderProgram, 'uResolution');
    shaderProgram.uTint = gl.getUniformLocation(shaderProgram, 'uTint');
    shaderProgram.uQuality = gl.getUniformLocation(shaderProgram, 'uQuality');

    // Return the initialized shader program for use in rendering or further configuration.
    return shaderProgram;
  }

  /**
   * Loads and compiles shader source.
   * @param {number} type - The shader type (gl.VERTEX_SHADER or gl.FRAGMENT_SHADER).
   * @param {string} source - The shader source code.
   * @returns {WebGLShader} The compiled shader.
   */
  loadShader = (type, source) => {
    const { gl } = this.engine;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    // if error clear
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`An error occurred compiling the shaders: ${log}`);
    }
    return shader;
  };

  /**
   * Renders the skybox using the specified shader program.
   * @param {Float32Array} viewDirectionProjectionInverse - The inverse view-direction-projection matrix.
   */
  renderSkybox(viewDirectionProjectionInverse) {
    if (!this.initialized || !this.shaderProgram) return; // Exit if the shader program is not initialized or available

    const { gl } = this.engine;

    // Early-Z skybox depth test: skybox quad sits at z=1.0, so rendering it after opaque
    // terrain/objects with LEQUAL skips 60-95% of skybox pixels on Apple TBDR GPUs.
    const prevDepthMask = true;
    gl.enable?.(gl.DEPTH_TEST);
    gl.depthFunc?.(gl.LEQUAL ?? 515);
    gl.depthMask?.(false);

    // Use the shader program for rendering
    gl.useProgram(this.shaderProgram);

    // Use cached VAO when available (eliminates 8-attrib disable loop per frame)
    let usingVao = false;
    if (
      typeof gl.createVertexArray === 'function' &&
      typeof gl.bindVertexArray === 'function' &&
      this.shaderProgram.aPosition >= 0 &&
      this.shaderProgram.aTextureCoord < 0
    ) {
      if (!this._vao) {
        this._vao = gl.createVertexArray();
        gl.bindVertexArray(this._vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.enableVertexAttribArray(this.shaderProgram.aPosition);
        gl.vertexAttribPointer(this.shaderProgram.aPosition, 3, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);
      }
      gl.bindVertexArray(this._vao);
      usingVao = true;
    } else {
      for (let i = 0; i < 8; i++) {
        gl.disableVertexAttribArray(i);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      if (this.shaderProgram.aPosition >= 0) {
        gl.enableVertexAttribArray(this.shaderProgram.aPosition);
        gl.vertexAttribPointer(this.shaderProgram.aPosition, 3, gl.FLOAT, false, 0, 0);
      }
      if (this.shaderProgram.aTextureCoord >= 0) {
        if (!this.uvBuffer) {
          this.uvBuffer = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuffer);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
            gl.STATIC_DRAW
          );
        } else {
          gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuffer);
        }
        gl.enableVertexAttribArray(this.shaderProgram.aTextureCoord);
        gl.vertexAttribPointer(this.shaderProgram.aTextureCoord, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      }
    }

    // Bind identity matrices for PXSL skybox shaders that declare standard MVP uniforms
    if (
      this.shaderProgram.pMatrixUniform ||
      this.shaderProgram.uModelMatrix ||
      this.shaderProgram.uViewMatrix
    ) {
      if (this.shaderProgram.pMatrixUniform)
        gl.uniformMatrix4fv(this.shaderProgram.pMatrixUniform, false, SKYBOX_IDENTITY_MAT4);
      if (this.shaderProgram.uModelMatrix)
        gl.uniformMatrix4fv(this.shaderProgram.uModelMatrix, false, SKYBOX_IDENTITY_MAT4);
      if (this.shaderProgram.uViewMatrix)
        gl.uniformMatrix4fv(this.shaderProgram.uViewMatrix, false, SKYBOX_IDENTITY_MAT4);
    }

    // Bind the cubemap or custom 2D skybox texture
    gl.activeTexture(gl.TEXTURE0);
    if (this.texture?.glTexture && this.shaderProgram.uSkyboxTexture) {
      gl.bindTexture(gl.TEXTURE_2D, this.texture.glTexture);
      gl.uniform1i(this.shaderProgram.uSkyboxTexture, 0);
    } else {
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.cubeMap);
      if (this.shaderProgram.uSkybox !== null && this.shaderProgram.uSkybox !== undefined) {
        gl.uniform1i(this.shaderProgram.uSkybox, 0);
      }
    }

    // Set the viewDirectionProjectionInverse matrix uniform for the shader
    if (this.shaderProgram.uViewDirectionProjectionInverse) {
      gl.uniformMatrix4fv(
        this.shaderProgram.uViewDirectionProjectionInverse,
        false,
        viewDirectionProjectionInverse
      );
    }

    // Pass bounded elapsed time in seconds so shader trig precision stays accurate
    const baseTime =
      typeof performance !== 'undefined'
        ? (performance.now() * 0.001) % 10000
        : (Date.now() * 0.001) % 10000;
    const scale = typeof this.timeScale === 'number' ? this.timeScale : 1;
    const time = scale === 1 ? baseTime : (baseTime * scale) % 10000;
    if (this.shaderProgram.uTime !== -1 && this.shaderProgram.uTime !== null) {
      gl.uniform1f(this.shaderProgram.uTime, time);
    }

    // Apply user/editor-authored skybox uniforms (tint, sunDir, density, ...).
    // Default uTint to neutral white when a custom PXSL shader declares it and
    // no explicit tint override is configured (otherwise WebGL leaves it 0,0,0).
    if (!this.skyboxParams?.tint) {
      const tintLoc = this.shaderProgram.uTint;
      if (tintLoc !== null && tintLoc !== undefined && tintLoc !== -1) {
        gl.uniform3fv(tintLoc, DEFAULT_SKYBOX_TINT);
      }
    }
    if (this.skyboxParams) this._applySkyboxParams(this.shaderProgram);

    // pass resolution if the shader expects it
    if (this.shaderProgram.uResolution !== undefined) {
      // try to grab drawing buffer size
      const resX = gl.drawingBufferWidth || this.engine.canvas.width || 800;
      const resY = gl.drawingBufferHeight || this.engine.canvas.height || 600;
      gl.uniform2f(this.shaderProgram.uResolution, resX, resY);
    }

    if (
      this.shaderProgram.uQuality !== null &&
      this.shaderProgram.uQuality !== undefined &&
      this.shaderProgram.uQuality !== -1
    ) {
      const q = this.engine?.performanceProfile?.skyboxQuality ?? 1.0;
      gl.uniform1f(this.shaderProgram.uQuality, q);
    }

    // Draw the skybox using TRIANGLE_STRIP and the specified number of vertices
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.numVertices);

    if (usingVao) {
      gl.bindVertexArray(null);
    } else {
      gl.disableVertexAttribArray(this.shaderProgram.aPosition);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }
    gl.depthFunc?.(gl.LESS ?? 513);
    gl.depthMask?.(prevDepthMask);
    gl.useProgram(null);
  }

  /**
   * Initializes the texture shader program.
   * @param {Object} param1 - The shader sources.
   * @param {string} param1.vs - The vertex shader source.
   * @param {string} param1.fs - The fragment shader source.
   * @returns {WebGLProgram} The shader program.
   */
  /**
   * Creates the texture skybox program using the shared texture skybox shaders.
   * @returns {WebGLProgram} The shader program.
   */
  createTextureSkyboxProgram() {
    const [vertexShaderSource, fragmentShaderSource] = fetchSkyboxShaderFiles('texture');
    const prog = this.initSkyboxShaderProgram(vertexShaderSource, fragmentShaderSource);
    prog.uSkyboxTexture = this.engine.gl.getUniformLocation(prog, 'uSkyboxTexture');
    prog.uSkyboxCenter = this.engine.gl.getUniformLocation(prog, 'uSkyboxCenter');
    return prog;
  }

  /**
   * Releases GPU buffers, textures, and shader programs owned by SkyboxManager.
   */
  dispose() {
    const gl = this.engine?.gl || this.gl;
    if (gl) {
      if (this._vao && typeof gl.deleteVertexArray === 'function') gl.deleteVertexArray(this._vao);
      if (this.shaderProgram) gl.deleteProgram(this.shaderProgram);
      if (this.cubeMap) gl.deleteTexture(this.cubeMap);
      if (this.buffer) gl.deleteBuffer(this.buffer);
      if (this.uvBuffer) gl.deleteBuffer(this.uvBuffer);
    }
    this._vao = null;
    this.shaderProgram = null;
    this.cubeMap = null;
    this.buffer = null;
    this.uvBuffer = null;
    this.texture = null;
    this.initialized = false;
    if (SkyboxManager.instance === this) {
      SkyboxManager.instance = null;
    }
  }
}
