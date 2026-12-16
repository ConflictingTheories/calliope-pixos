import { fetchSkyboxShaderFiles } from 'pixospritz-core/engine/core/render/shaders.js';
import { createPxslPreview } from './shader-preview.js';

/**
 * Creates fallback cubemap.
 * @param {WebGLRenderingContext} gl - GL.
 * @returns {*}
 */
function createFallbackCubemap(gl) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
  const faces = [
    [gl.TEXTURE_CUBE_MAP_POSITIVE_X, [30, 41, 59, 255]],
    [gl.TEXTURE_CUBE_MAP_NEGATIVE_X, [30, 41, 59, 255]],
    [gl.TEXTURE_CUBE_MAP_POSITIVE_Y, [15, 23, 42, 255]],
    [gl.TEXTURE_CUBE_MAP_NEGATIVE_Y, [10, 14, 26, 255]],
    [gl.TEXTURE_CUBE_MAP_POSITIVE_Z, [35, 48, 70, 255]],
    [gl.TEXTURE_CUBE_MAP_NEGATIVE_Z, [26, 36, 54, 255]],
  ];
  for (const [target, rgba] of faces) {
    gl.texImage2D(target, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  }
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

/**
 * Computes an inverse view-direction-projection matrix for a yaw/pitch camera
 * looking outward into the skybox dome.
 * @param {number} yaw - Yaw.
 * @param {number} pitch - Pitch.
 * @param {number} aspect - Aspect.
 * @returns {Float32Array}
 */
function buildInvViewProj(yaw, pitch, aspect) {
  const fov = (65 * Math.PI) / 180;
  const f = 1 / Math.tan(fov / 2);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);

  // Camera basis vectors (right, up, forward)
  const rx = cy;
  const ry = 0;
  const rz = -sy;
  const fx = sy * cp;
  const fy = sp;
  const fz = cy * cp;
  const ux = -sy * sp;
  const uy = cp;
  const uz = -cy * sp;

  // Clip (x, y, 1, 1) -> world ray: right*(x*aspect/f) + up*(y/f) + forward
  const sx = aspect / f;
  const syScale = 1 / f;
  return new Float32Array([
    rx * sx,
    ry * sx,
    rz * sx,
    0,
    ux * syScale,
    uy * syScale,
    uz * syScale,
    0,
    fx,
    fy,
    fz,
    0,
    0,
    0,
    0,
    1,
  ]);
}

/**
 * Starts a live animated WebGL preview for a built-in engine skybox shader preset.
 * Returns a controller `{ destroy, setCamera(yaw, pitch) }` or null if WebGL is unavailable.
 * @param {HTMLCanvasElement} canvas - Canvas.
 * @param {string} presetId - Preset ID.
 * @param {*} [optionsRef] - Options ref.
 * @returns {Object|null}
 */
export function createBuiltinSkyboxPreview(canvas, presetId, optionsRef = null) {
  if (!canvas) return null;
  let gl = null;
  try {
    gl =
      canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: false }) ||
      canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: false });
  } catch {
    return null;
  }
  if (!gl) return null;

  const [vsSource, fsSource] = fetchSkyboxShaderFiles(presetId || 'cosmic');
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'Compile failed';
      gl.deleteShader(sh);
      throw new Error(log);
    }
    return sh;
  };

  const vs = compile(gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) || 'Link failed';
    gl.deleteProgram(program);
    throw new Error(info);
  }

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, 1, -1, 1, -1, 1, 1, 1, 1, 1]),
    gl.STATIC_DRAW
  );

  const cubemap = createFallbackCubemap(gl);
  const aPosition = gl.getAttribLocation(program, 'aPosition');
  const uSkybox = gl.getUniformLocation(program, 'uSkybox');
  const uInv = gl.getUniformLocation(program, 'uViewDirectionProjectionInverse');
  const uTime = gl.getUniformLocation(program, 'uTime');
  const uResolution = gl.getUniformLocation(program, 'uResolution');

  let yaw = 0;
  let pitch = 0.14;
  let autoSpin = true;
  let rafId = 0;
  let destroyed = false;
  const startedAt = performance.now();

  const render = now => {
    if (destroyed) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || canvas.width || 480));
    const h = Math.max(1, Math.round(rect.height || canvas.height || 260));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (aPosition >= 0) {
      gl.enableVertexAttribArray(aPosition);
      gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cubemap);
    if (uSkybox !== null) gl.uniform1i(uSkybox, 0);

    const opts = optionsRef?.current || {};
    const timeScale = Number.isFinite(Number(opts.timeScale)) ? Number(opts.timeScale) : 1;
    const elapsed = ((now - startedAt) * 0.001 * Math.max(0, timeScale)) % 10000;
    if (uTime !== null) gl.uniform1f(uTime, elapsed);
    if (uResolution !== null) gl.uniform2f(uResolution, w, h);
    if (autoSpin) {
      yaw = ((now - startedAt) * 0.00018 * Math.max(0.15, timeScale)) % (Math.PI * 2);
    }
    if (uInv !== null) {
      gl.uniformMatrix4fv(uInv, false, buildInvViewProj(yaw, pitch, w / h));
    }

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    rafId = requestAnimationFrame(render);
  };

  rafId = requestAnimationFrame(render);

  return {
    setCamera(nextYaw, nextPitch) {
      autoSpin = false;
      yaw = nextYaw;
      pitch = Math.max(-1.2, Math.min(1.2, nextPitch));
    },
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      try {
        gl.deleteProgram(program);
        gl.deleteBuffer(buffer);
        gl.deleteTexture(cubemap);
      } catch {
        /* ignore cleanup errors */
      }
    },
  };
}

/**
 * Starts a live animated WebGL2 preview for a custom PXSL skybox shader.
 * @param {HTMLCanvasElement} canvas - Canvas.
 * @param {*} pxslSource - PXSL source.
 * @param {*} [uniformOverridesRef] - Uniform overrides ref.
 * @returns {*}
 */
export function createCustomSkyboxPreview(canvas, pxslSource, uniformOverridesRef = null) {
  return createPxslPreview(canvas, pxslSource, uniformOverridesRef);
}
