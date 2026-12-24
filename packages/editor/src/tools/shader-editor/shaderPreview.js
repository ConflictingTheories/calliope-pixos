import { flow } from 'mushu-flow/core';
import { PXSLTranspiler } from 'pixospritz-core/engine/shaders/pxsl/index.js';
import { isPlaytestActive } from '../../playtest/playtestState.js';

const IDENTITY_4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const IDENTITY_3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const VERTEX_STRIDE = 12 * Float32Array.BYTES_PER_ELEMENT;

/**
 * Converts the input to web gl2.
 * @param {string} source - Source.
 * @param {*} stage - Stage.
 * @returns {string}
 */
function toWebGL2(source, stage) {
  let glsl = source
    .replace(/^\s*precision\s+\w+\s+float\s*;?/gm, '')
    // Avoid variable/function name collisions in GLSL ES 300 when `texture2D` becomes `texture`.
    .replace(/\btexture\b(?!\s*\()/g, 'pxTexture')
    .replace(/\battribute\b/g, 'in')
    .replace(/\bvarying\b/g, stage === 'vertex' ? 'out' : 'in')
    .replace(/\btexture2D\s*\(/g, 'texture(');

  if (stage === 'fragment') {
    glsl = glsl.replace(/\bgl_FragColor\b/g, 'pxFragmentColor');
    glsl = `out vec4 pxFragmentColor;\n${glsl}`;
  }

  return `#version 300 es\nprecision highp float;\n${glsl}`;
}

/**
 * @param {string} source - Source.
 * @returns {{ name: any, vs: any, fs: any, transpileMs: number }}
 */
export function transpilePxsl(source) {
  const startedAt = performance.now();
  const result = PXSLTranspiler.transpile(source);
  if (!result.vs || !result.fs) {
    throw new Error('A previewable PXSL shader needs both @vertex and @fragment stages.');
  }

  return {
    name: result.name,
    vs: toWebGL2(result.vs, 'vertex'),
    fs: toWebGL2(result.fs, 'fragment'),
    transpileMs: performance.now() - startedAt,
  };
}

/**
 * Compiles program.
 * @param {WebGLRenderingContext} gl - GL.
 * @param {*} vertexSource - Vertex source.
 * @param {*} fragmentSource - Fragment source.
 */
function compileProgram(gl, vertexSource, fragmentSource) {
  const compileStage = (type, source, label) => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error(`Could not create ${label} shader.`);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) || 'Unknown compile error';
      gl.deleteShader(shader);
      throw new Error(`${label}: ${message}`);
    }
    return shader;
  };

  const vertexShader = compileStage(gl.VERTEX_SHADER, vertexSource, 'Vertex');
  let fragmentShader;
  let program;
  try {
    fragmentShader = compileStage(gl.FRAGMENT_SHADER, fragmentSource, 'Fragment');
    program = gl.createProgram();
    if (!program) throw new Error('Could not create shader program.');
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Link: ${gl.getProgramInfoLog(program) || 'Unknown link error'}`);
    }
    return program;
  } catch (error) {
    if (program) gl.deleteProgram(program);
    throw error;
  } finally {
    gl.deleteShader(vertexShader);
    if (fragmentShader) gl.deleteShader(fragmentShader);
  }
}

/**
 * Creates preview texture.
 * @param {WebGLRenderingContext} gl - GL.
 * @returns {Texture}
 */
function createPreviewTexture(gl) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

  const pixels = new Uint8Array(16 * 16 * 4);
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const i = (y * 16 + x) * 4;
      const checker = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0;
      const ring = Math.sin(Math.hypot(x - 7.5, y - 7.5) * 1.25) > 0;
      pixels[i] = checker ? 235 : ring ? 45 : 20;
      pixels[i + 1] = checker ? 180 : ring ? 125 : 55;
      pixels[i + 2] = checker ? 80 : ring ? 220 : 140;
      pixels[i + 3] = 255;
    }
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 16, 16, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  return texture;
}

/**
 * @param {string} name - Name.
 * @param {string} type - Type.
 * @returns {number|Array|null}
 */
function uniformDefault(name, type) {
  const lowerName = name.toLowerCase();
  if (type === 'mat4') return IDENTITY_4;
  if (type === 'mat3') return IDENTITY_3;
  if (type === 'sampler2D' || type === 'samplerCube') return 0;
  if (type === 'int' || type === 'bool') return 1;
  if (type === 'vec2') return [1, 1];
  if (type === 'vec3') {
    if (lowerName.includes('water')) return [0.18, 0.48, 0.88];
    if (lowerName.includes('glow') || lowerName.includes('fire')) return [1, 0.68, 0.2];
    if (lowerName.includes('color') || lowerName.includes('tint')) return [0.9, 0.65, 0.3];
    return [0.8, 0.8, 0.8];
  }
  if (type === 'vec4') return [0.9, 0.65, 0.3, 1];
  if (type === 'float') {
    if (lowerName.includes('amplitude')) return 0.12;
    if (lowerName.includes('transparency')) return 0.35;
    if (lowerName.includes('intensity') || lowerName.includes('reflectivity')) return 0.65;
    if (lowerName.includes('speed')) return 1;
    return 1;
  }
  return null;
}

/**
 * Sets uniform.
 * @param {WebGLRenderingContext} gl - GL.
 * @param {*} program - Program.
 * @param {string} name - Name.
 * @param {string} type - Type.
 * @param {*} value - Value.
 */
const programUniformCache = new WeakMap();

/**
 * Resolves and caches a uniform location for a WebGLProgram.
 * @param {WebGLRenderingContext} gl - GL.
 * @param {WebGLProgram} program - Program.
 * @param {string} name - Uniform name.
 * @returns {WebGLUniformLocation|null}
 */
function getCachedUniformLocation(gl, program, name) {
  let map = programUniformCache.get(program);
  if (!map) {
    map = new Map();
    programUniformCache.set(program, map);
  }
  if (map.has(name)) return map.get(name);
  const loc = gl.getUniformLocation(program, name);
  map.set(name, loc);
  return loc;
}

function setUniform(gl, program, name, type, value) {
  const location = getCachedUniformLocation(gl, program, name);
  if (location === null) return;
  if (type === 'mat4') gl.uniformMatrix4fv(location, false, value);
  else if (type === 'mat3') gl.uniformMatrix3fv(location, false, value);
  else if (type === 'sampler2D' || type === 'int' || type === 'bool') {
    gl.uniform1i(location, value);
  } else if (type === 'vec2') gl.uniform2fv(location, value);
  else if (type === 'vec3') gl.uniform3fv(location, value);
  else if (type === 'vec4') gl.uniform4fv(location, value);
  else if (type === 'float') gl.uniform1f(location, value);
}

/**
 * Sets constant attribute.
 * @param {WebGLRenderingContext} gl - GL.
 * @param {*} program - Program.
 * @param {string} name - Name.
 * @param {*} values - Values.
 */
function setConstantAttribute(gl, program, name, values) {
  const location = gl.getAttribLocation(program, name);
  if (location < 0) return;
  gl.disableVertexAttribArray(location);
  if (values.length === 2) gl.vertexAttrib2fv(location, values);
  else if (values.length === 3) gl.vertexAttrib3fv(location, values);
  else gl.vertexAttrib4fv(location, values);
}

/**
 * Create a live, animated PXSL preview using the WebGL2 render loop.
 * @param {HTMLCanvasElement} canvas - Canvas.
 * @param {string} source - Source.
 * @param {*} [uniformOverridesRef] - Uniform overrides ref.
 * @returns {{ transpileMs: any, compileMs: number, uniforms: Array<any>, destroy: Function }}
 */
export function createPxslPreview(canvas, source, uniformOverridesRef = null) {
  const compiled = transpilePxsl(source);
  const runtime = flow(canvas);
  if (!runtime) throw new Error('WebGL2 is not available for shader preview.');

  let program = null;
  let vertexBuffer = null;
  let texture = null;
  let compileMs = 0;
  const discoveredUniforms = [];

  const plugin = {
    init(ctx) {
      const compileStartedAt = performance.now();
      program = compileProgram(ctx.gl, compiled.vs, compiled.fs);
      compileMs = performance.now() - compileStartedAt;

      const gl = ctx.gl;
      const positions = new Float32Array([
        -1, -1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, -1, 0, 1, 0, 0, 0, 1, 1, 1, 1, 1, -1, 1, 0, 0, 1,
        0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1,
      ]);
      vertexBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
      texture = createPreviewTexture(gl);

      const attrs = [
        ['aVertexPosition', 3, 0],
        ['aTextureCoord', 2, 3 * 4],
        ['aVertexNormal', 3, 5 * 4],
        ['aVertexColor', 4, 8 * 4],
      ];
      gl.useProgram(program);
      for (const [name, size, offset] of attrs) {
        const location = gl.getAttribLocation(program, name);
        if (location < 0) continue;
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, VERTEX_STRIDE, offset);
      }
      setConstantAttribute(gl, program, 'aVertexTangent', [1, 0, 0, 1]);

      const uniforms = new Map();
      const declarations = `${compiled.vs}\n${compiled.fs}`.matchAll(
        /uniform\s+(float|int|bool|vec2|vec3|vec4|mat3|mat4|sampler2D|samplerCube)\s+(\w+)/g
      );
      for (const [, type, name] of declarations) uniforms.set(name, type);
      for (const [name, type] of uniforms) {
        if (name === 'uTime' || name === 'uResolution') continue;
        const defVal = uniformDefault(name, type);
        setUniform(gl, program, name, type, defVal);
        if (['float', 'int', 'bool', 'vec3'].includes(type)) {
          discoveredUniforms.push({ name, type, defaultValue: defVal });
        }
      }
      if (uniforms.has('uTexture')) setUniform(gl, program, 'uTexture', 'sampler2D', 0);
      if (uniforms.has('uDiffuseMap')) setUniform(gl, program, 'uDiffuseMap', 'sampler2D', 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.clearColor(0.035, 0.045, 0.08, 1);
    },
    render(ctx) {
      if (
        isPlaytestActive() ||
        (typeof document !== 'undefined' && document.hidden) ||
        (canvas &&
          (canvas.offsetParent === null ||
            (typeof canvas.closest === 'function' && canvas.closest('[hidden]'))))
      ) {
        return;
      }
      const gl = ctx.gl;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      const rawScale = uniformOverridesRef?.current?.timeScale;
      const timeScale =
        rawScale !== undefined && Number.isFinite(Number(rawScale))
          ? Math.max(0, Number(rawScale))
          : 1;
      setUniform(gl, program, 'uTime', 'float', ctx.time * timeScale);
      setUniform(gl, program, 'uResolution', 'vec2', [ctx.width, ctx.height]);
      if (uniformOverridesRef?.current) {
        for (const { name, type } of discoveredUniforms) {
          if (name in uniformOverridesRef.current) {
            setUniform(gl, program, name, type, uniformOverridesRef.current[name]);
          }
        }
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    destroy(ctx) {
      if (program) ctx.gl.deleteProgram(program);
      if (vertexBuffer) ctx.gl.deleteBuffer(vertexBuffer);
      if (texture) ctx.gl.deleteTexture(texture);
      program = null;
      vertexBuffer = null;
      texture = null;
    },
  };

  try {
    runtime.use(plugin).go();
  } catch (error) {
    runtime.destroy();
    throw error;
  }

  return {
    transpileMs: compiled.transpileMs,
    compileMs,
    uniforms: discoveredUniforms,
    destroy: () => runtime.destroy(),
  };
}
