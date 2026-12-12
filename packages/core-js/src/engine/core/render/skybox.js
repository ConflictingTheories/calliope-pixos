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

import { fetchSkyboxShaderFiles } from './shaders.js';

/**
 * SkyboxManager - Manages skybox rendering, including shader switching and cubemap setup.
 */
export default class SkyboxManager {
  /**
   * Changes the active skybox shader at runtime.
   * @param {string} shaderName - The shader name (e.g., 'cosmic', 'sunset', 'morning', 'sky').
   */
  async setSkyboxShader(shaderName) {
    if (!this.engine.gl) return;
    this.gl = this.engine.gl;
    // Use static imports via fetchSkyboxShaderFiles
    const [vs, fs] = fetchSkyboxShaderFiles(shaderName);
    const nextProgram = this.initSkyboxShaderProgram(vs, fs);
    if (this.shaderProgram && this.shaderProgram !== nextProgram) {
      this.gl.deleteProgram(this.shaderProgram);
    }
    this.shaderProgram = nextProgram;
    this.activeShader = String(shaderName || 'cosmic');
    // Optionally re-init buffer/cubemap if needed
  }

  /**
   * Lists the built-in skybox shader presets available to the editor & runtime.
   * @returns {{value: string, label: string, description: string}[]}
   */
  static listSkyboxPresets() {
    return [
      { value: 'cosmic', label: 'Cosmic', description: 'Starfield nebula with drifting auroras.' },
      { value: 'morning', label: 'Morning', description: 'Soft blue dawn with warm horizon glow.' },
      {
        value: 'sky',
        label: 'Clear Sky',
        description: 'Bright daytime gradient with cloud wisps.',
      },
      { value: 'sunset', label: 'Sunset', description: 'Violet-orange dusk banding.' },
      { value: 'matrix', label: 'Matrix', description: 'Digital code rain void.' },
      { value: 'neon', label: 'Neon', description: 'Cyberpunk magenta/cyan gradient.' },
    ];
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
      this.timeScale = Number(params.timeScale) || 0;
    }
  }

  /**
   * Applies the accumulated `skyboxParams` to the active program each frame.
   * @param {WebGLProgram} program
   */
  _applySkyboxParams(program) {
    const gl = this.gl;
    if (!gl || !program || !this.skyboxParams) return;
    for (const [key, raw] of Object.entries(this.skyboxParams)) {
      if (key === 'timeScale') continue;
      const loc = gl.getUniformLocation(program, `u${key.charAt(0).toUpperCase()}${key.slice(1)}`);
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
   * @returns {SkyboxManager} The singleton instance.
   */
  constructor(renderManager) {
    if (!SkyboxManager.instance) {
      /** @type {RenderManager} */
      this.renderManager = renderManager;
      /** @type {GLEngine} */
      this.engine = renderManager.engine;
      SkyboxManager.instance = this;
    }

    return SkyboxManager.instance;
  }

  /**
   * Initializes the skybox with optional texture and shader.
   * @param {string|null} textureSrc - The texture source (loaded from bundle zip).
   * @param {string} shaderName - The shader name.
   * @param {number[]} centre - The skybox center [x, y, z].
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

    // Create cubemap for skybox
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

    // Set up and cache the attribute location for 'aPosition'.
    shaderProgram.aPosition = gl.getAttribLocation(shaderProgram, 'aPosition');
    // Note: Don't enable vertex attrib array here - do it at render time to avoid WebGL state issues

    // Cache the uniform locations for various uniforms used in the shaders.
    shaderProgram.pMatrixUniform = gl.getUniformLocation(shaderProgram, 'uProjectionMatrix');
    shaderProgram.uSkybox = gl.getUniformLocation(shaderProgram, 'uSkybox');
    shaderProgram.uViewDirectionProjectionInverse = gl.getUniformLocation(
      shaderProgram,
      'uViewDirectionProjectionInverse'
    );
    shaderProgram.uTime = gl.getUniformLocation(shaderProgram, 'uTime');
    shaderProgram.uResolution = gl.getUniformLocation(shaderProgram, 'uResolution');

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

    // Reset all vertex attrib arrays to prevent errors from other shaders
    for (let i = 0; i < 8; i++) {
      gl.disableVertexAttribArray(i);
    }

    // Use the shader program for rendering
    gl.useProgram(this.shaderProgram);

    // Bind the buffer containing vertex data (assuming it's already set up)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);

    // Enable the attribute array for 'aPosition'
    gl.enableVertexAttribArray(this.shaderProgram.aPosition);

    // Specify how the buffer data should be read from the currently bound buffer
    gl.vertexAttribPointer(this.shaderProgram.aPosition, 3, gl.FLOAT, false, 0, 0);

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

    // Apply user/editor-authored skybox uniforms (tint, sunDir, density, ...)
    if (this.skyboxParams) this._applySkyboxParams(this.shaderProgram);

    // pass resolution if the shader expects it
    if (this.shaderProgram.uResolution !== undefined) {
      // try to grab drawing buffer size
      const resX = gl.drawingBufferWidth || this.engine.canvas.width || 800;
      const resY = gl.drawingBufferHeight || this.engine.canvas.height || 600;
      gl.uniform2f(this.shaderProgram.uResolution, resX, resY);
    }

    // Draw the skybox using TRIANGLE_STRIP and the specified number of vertices
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.numVertices);

    // Disable the vertex attrib array and unbind the buffer/program after drawing
    gl.disableVertexAttribArray(this.shaderProgram.aPosition);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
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
   * Initializes the texture shader program (loads textures from bundle zip).
   */
  initTextureShaderProgram = ({ vs: vsSource, fs: fsSource }) => {
    const { gl } = this.engine;
    const self = this;
    const vertexShader = this.loadShader(gl.VERTEX_SHADER, vsSource);
    const fragmentShader = this.loadShader(gl.FRAGMENT_SHADER, fsSource);

    // generate shader program
    let shaderProgram = gl.createProgram();
    gl.attachShader(shaderProgram, vertexShader);
    gl.attachShader(shaderProgram, fragmentShader);
    gl.linkProgram(shaderProgram);
    const linked = gl.getProgramParameter(shaderProgram, gl.LINK_STATUS);
    gl.detachShader(shaderProgram, vertexShader);
    gl.detachShader(shaderProgram, fragmentShader);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    if (!linked) {
      const info = gl.getProgramInfoLog(shaderProgram);
      gl.deleteProgram(shaderProgram);
      throw new Error(`WebGL unable to initialize the shader program: ${info}`);
    }

    // Set up attribute locations
    shaderProgram.aVertexPosition = gl.getAttribLocation(shaderProgram, 'aVertexPosition');
    gl.enableVertexAttribArray(shaderProgram.aVertexPosition);

    // Set up uniform locations
    shaderProgram.uSkyboxTexture = gl.getUniformLocation(shaderProgram, 'uSkyboxTexture');
    shaderProgram.uSkyboxCenter = gl.getUniformLocation(shaderProgram, 'uSkyboxCenter');
    shaderProgram.uProjectionMatrix = gl.getUniformLocation(shaderProgram, 'uProjectionMatrix');
    shaderProgram.uModelMatrix = gl.getUniformLocation(shaderProgram, 'uModelMatrix');
    shaderProgram.uViewMatrix = gl.getUniformLocation(shaderProgram, 'uViewMatrix');
    // Set up uniform functions
    shaderProgram.setMatrixUniforms = function () {
      const modelMatrix = self.uModelMat;
      const viewMatrix = self.camera.uViewMat;
      const projectionMatrix = self.uProjMat;
      gl.uniformMatrix4fv(this.uProjectionMatrix, false, projectionMatrix);
      gl.uniformMatrix4fv(this.uModelMatrix, false, modelMatrix);
      gl.uniformMatrix4fv(this.uViewMatrix, false, viewMatrix);
    };

    this.shaderProgram = shaderProgram;
    return shaderProgram;
  };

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
      if (this.shaderProgram) gl.deleteProgram(this.shaderProgram);
      if (this.cubeMap) gl.deleteTexture(this.cubeMap);
      if (this.buffer) gl.deleteBuffer(this.buffer);
    }
    this.shaderProgram = null;
    this.cubeMap = null;
    this.buffer = null;
    this.texture = null;
    this.initialized = false;
  }
}
