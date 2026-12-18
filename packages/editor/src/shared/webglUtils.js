/*
 * ---------------------------------------------------------------
 *          PixoSpritz – Editor – WebGL Utilities
 * ---------------------------------------------------------------
 * Copyright (c) 2022‑2025  Kyle Derby MacInnis
 *
 * Shared WebGL utilities for 3D rendering across multiple editors.
 * Includes shader compilation, matrix math, and common rendering setup.
 */

/**
 * Compile a WebGL shader from source
 * @param {WebGLRenderingContext} gl - GL.
 * @param {string} type - Type.
 * @param {string} source - Source.
 * @returns {*|null}
 */
export function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error('Shader compilation error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }

  return shader;
}

/**
 * Create and link a WebGL program from vertex and fragment shaders
 * @param {WebGLRenderingContext} gl - GL.
 * @param {*} vertexSource - Vertex source.
 * @param {*} fragmentSource - Fragment source.
 * @returns {*|null}
 */
export function createProgram(gl, vertexSource, fragmentSource) {
  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);

  if (!vertexShader || !fragmentShader) {
    return null;
  }

  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);

  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('Program link error:', gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }

  return program;
}

/**
 * Initialize WebGL 2.0 context with common settings
 * @param {HTMLCanvasElement} canvas - Canvas.
 * @returns {*|null}
 */
export function initWebGL2(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: true,
    premultipliedAlpha: false,
  });

  if (!gl) {
    console.error('WebGL 2.0 not supported');
    return null;
  }

  // Enable common features
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  return gl;
}

/**
 * Create a texture from an image
 * @param {WebGLRenderingContext} gl - GL.
 * @param {*} image - Image.
 * @returns {Texture}
 */
export function createTextureFromImage(gl, image) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);

  // Set texture parameters
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  // Upload image
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);

  return texture;
}

/**
 * Resize canvas and update viewport
 * @param {HTMLCanvasElement} canvas - Canvas.
 * @param {WebGLRenderingContext} gl - GL.
 */
export function resizeCanvas(canvas, gl) {
  const displayWidth = canvas.clientWidth;
  const displayHeight = canvas.clientHeight;
  // Render at device resolution (capped) so pixel-art tiles stay crisp on
  // HiDPI displays. Pointer coordinates remain in CSS pixels; picking uses
  // getBoundingClientRect(), so it is unaffected by the backing size.
  const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
  const backingWidth = Math.max(1, Math.round(displayWidth * ratio));
  const backingHeight = Math.max(1, Math.round(displayHeight * ratio));

  if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
    canvas.width = backingWidth;
    canvas.height = backingHeight;
    gl.viewport(0, 0, backingWidth, backingHeight);
  }
}

// ============================================
// Matrix Math (4x4)
// ============================================

/**
 * Creates mat4.
 * @returns {Float32Array}
 */
export function createMat4() {
  return new Float32Array(16);
}

/**
 * Handles identity.
 * @param {*} out - Out.
 * @returns {*}
 */
export function identity(out) {
  out[0] = 1;
  out[1] = 0;
  out[2] = 0;
  out[3] = 0;
  out[4] = 0;
  out[5] = 1;
  out[6] = 0;
  out[7] = 0;
  out[8] = 0;
  out[9] = 0;
  out[10] = 1;
  out[11] = 0;
  out[12] = 0;
  out[13] = 0;
  out[14] = 0;
  out[15] = 1;
  return out;
}

/**
 * Handles perspective.
 * @param {*} out - Out.
 * @param {number} fovy - Fovy.
 * @param {number} aspect - Aspect.
 * @param {number} near - Near.
 * @param {number} far - Far.
 * @returns {*}
 */
export function perspective(out, fovy, aspect, near, far) {
  const f = 1.0 / Math.tan(fovy / 2);
  out[0] = f / aspect;
  out[1] = 0;
  out[2] = 0;
  out[3] = 0;
  out[4] = 0;
  out[5] = f;
  out[6] = 0;
  out[7] = 0;
  out[8] = 0;
  out[9] = 0;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[12] = 0;
  out[13] = 0;
  out[14] = (2 * far * near) / (near - far);
  out[15] = 0;
  return out;
}

/**
 * Handles ortho.
 * @param {*} out - Out.
 * @param {number} left - Left.
 * @param {number} right - Right.
 * @param {number} bottom - Bottom.
 * @param {number} top - Top.
 * @param {number} near - Near.
 * @param {number} far - Far.
 * @returns {*}
 */
export function ortho(out, left, right, bottom, top, near, far) {
  const lr = 1 / (left - right);
  const bt = 1 / (bottom - top);
  const nf = 1 / (near - far);
  out[0] = -2 * lr;
  out[1] = 0;
  out[2] = 0;
  out[3] = 0;
  out[4] = 0;
  out[5] = -2 * bt;
  out[6] = 0;
  out[7] = 0;
  out[8] = 0;
  out[9] = 0;
  out[10] = 2 * nf;
  out[11] = 0;
  out[12] = (left + right) * lr;
  out[13] = (top + bottom) * bt;
  out[14] = (far + near) * nf;
  out[15] = 1;
  return out;
}

/**
 * Handles look at.
 * @param {*} out - Out.
 * @param {*} eye - Eye.
 * @param {*} center - Center.
 * @param {*} up - Up.
 * @returns {*}
 */
export function lookAt(out, eye, center, up) {
  const eyex = eye[0],
    eyey = eye[1],
    eyez = eye[2];
  const upx = up[0],
    upy = up[1],
    upz = up[2];
  const centerx = center[0],
    centery = center[1],
    centerz = center[2];

  let z0 = eyex - centerx;
  let z1 = eyey - centery;
  let z2 = eyez - centerz;

  let len = 1 / Math.sqrt(z0 * z0 + z1 * z1 + z2 * z2);
  z0 *= len;
  z1 *= len;
  z2 *= len;

  let x0 = upy * z2 - upz * z1;
  let x1 = upz * z0 - upx * z2;
  let x2 = upx * z1 - upy * z0;
  len = Math.sqrt(x0 * x0 + x1 * x1 + x2 * x2);
  if (!len) {
    x0 = 0;
    x1 = 0;
    x2 = 0;
  } else {
    len = 1 / len;
    x0 *= len;
    x1 *= len;
    x2 *= len;
  }

  let y0 = z1 * x2 - z2 * x1;
  let y1 = z2 * x0 - z0 * x2;
  let y2 = z0 * x1 - z1 * x0;

  out[0] = x0;
  out[1] = y0;
  out[2] = z0;
  out[3] = 0;
  out[4] = x1;
  out[5] = y1;
  out[6] = z1;
  out[7] = 0;
  out[8] = x2;
  out[9] = y2;
  out[10] = z2;
  out[11] = 0;
  out[12] = -(x0 * eyex + x1 * eyey + x2 * eyez);
  out[13] = -(y0 * eyex + y1 * eyey + y2 * eyez);
  out[14] = -(z0 * eyex + z1 * eyey + z2 * eyez);
  out[15] = 1;

  return out;
}

/**
 * Handles translate.
 * @param {*} out - Out.
 * @param {number} a - A.
 * @param {number} v - V.
 * @returns {*}
 */
export function translate(out, a, v) {
  const x = v[0],
    y = v[1],
    z = v[2];

  out[0] = a[0];
  out[1] = a[1];
  out[2] = a[2];
  out[3] = a[3];
  out[4] = a[4];
  out[5] = a[5];
  out[6] = a[6];
  out[7] = a[7];
  out[8] = a[8];
  out[9] = a[9];
  out[10] = a[10];
  out[11] = a[11];
  out[12] = a[0] * x + a[4] * y + a[8] * z + a[12];
  out[13] = a[1] * x + a[5] * y + a[9] * z + a[13];
  out[14] = a[2] * x + a[6] * y + a[10] * z + a[14];
  out[15] = a[3] * x + a[7] * y + a[11] * z + a[15];

  return out;
}

/**
 * Handles multiply.
 * @param {*} out - Out.
 * @param {number} a - A.
 * @param {number} b - B.
 * @returns {*}
 */
export function multiply(out, a, b) {
  const a00 = a[0],
    a01 = a[1],
    a02 = a[2],
    a03 = a[3];
  const a10 = a[4],
    a11 = a[5],
    a12 = a[6],
    a13 = a[7];
  const a20 = a[8],
    a21 = a[9],
    a22 = a[10],
    a23 = a[11];
  const a30 = a[12],
    a31 = a[13],
    a32 = a[14],
    a33 = a[15];

  const b00 = b[0],
    b01 = b[1],
    b02 = b[2],
    b03 = b[3];
  const b10 = b[4],
    b11 = b[5],
    b12 = b[6],
    b13 = b[7];
  const b20 = b[8],
    b21 = b[9],
    b22 = b[10],
    b23 = b[11];
  const b30 = b[12],
    b31 = b[13],
    b32 = b[14],
    b33 = b[15];

  out[0] = a00 * b00 + a10 * b01 + a20 * b02 + a30 * b03;
  out[1] = a01 * b00 + a11 * b01 + a21 * b02 + a31 * b03;
  out[2] = a02 * b00 + a12 * b01 + a22 * b02 + a32 * b03;
  out[3] = a03 * b00 + a13 * b01 + a23 * b02 + a33 * b03;
  out[4] = a00 * b10 + a10 * b11 + a20 * b12 + a30 * b13;
  out[5] = a01 * b10 + a11 * b11 + a21 * b12 + a31 * b13;
  out[6] = a02 * b10 + a12 * b11 + a22 * b12 + a32 * b13;
  out[7] = a03 * b10 + a13 * b11 + a23 * b12 + a33 * b13;
  out[8] = a00 * b20 + a10 * b21 + a20 * b22 + a30 * b23;
  out[9] = a01 * b20 + a11 * b21 + a21 * b22 + a31 * b23;
  out[10] = a02 * b20 + a12 * b21 + a22 * b22 + a32 * b23;
  out[11] = a03 * b20 + a13 * b21 + a23 * b22 + a33 * b23;
  out[12] = a00 * b30 + a10 * b31 + a20 * b32 + a30 * b33;
  out[13] = a01 * b30 + a11 * b31 + a21 * b32 + a31 * b33;
  out[14] = a02 * b30 + a12 * b31 + a22 * b32 + a32 * b33;
  out[15] = a03 * b30 + a13 * b31 + a23 * b32 + a33 * b33;

  return out;
}

// ============================================
// Default Shaders for Map/Tileset Rendering
// ============================================

export const defaultVertexShader = `#version 300 es
precision highp float;

in vec3 aPosition;
in vec2 aTexCoord;
in vec3 aNormal;

uniform mat4 uModelViewMatrix;
uniform mat4 uProjectionMatrix;
uniform mat4 uModelMatrix;

out vec2 vTexCoord;
out vec3 vNormal;
out vec3 vPosition;
out vec3 vWorldPos;

void main() {
  gl_Position = uProjectionMatrix * uModelViewMatrix * vec4(aPosition, 1.0);
  vTexCoord = aTexCoord;
  vNormal = aNormal;
  vPosition = aPosition;
  vWorldPos = (uModelMatrix * vec4(aPosition, 1.0)).xyz;
}
`;

export const defaultFragmentShader = `#version 300 es
precision highp float;

in vec2 vTexCoord;
in vec3 vNormal;
in vec3 vPosition;
in vec3 vWorldPos;

// Per-light struct mirrors the engine light uniform convention
// (uLights[i].enabled/.position/.color/.density/.intensity/.lightType/.direction/.coneCos)
struct PreviewLight {
  float enabled;
  vec3 position;
  vec3 color;
  float density;
  float intensity;
  float lightType; // 0 = point, 1 = directional, 2 = spot, 3 = ambient
  vec3 direction;
  float coneCos;
};

uniform sampler2D uTexture;
uniform bool uUseTexture;
uniform vec3 uColor;
uniform float uAlpha;
uniform bool uUnlit;
uniform bool uShowGrid;
uniform bool uIsHovered;
uniform bool uUseLights;
uniform bool uUseAtmosphere;
uniform bool uHeightHeatmap;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform float uRimLightStrength;
uniform vec3 uRimLightColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uFogHeightFalloff;
uniform vec3 uCameraPos;
uniform PreviewLight uLights[16];

out vec4 fragColor;

void main() {
  vec4 color;

  if (uUseTexture) {
    color = texture(uTexture, vTexCoord);
    if (color.a < 0.1) discard;
  } else {
    color = vec4(uColor, uAlpha > 0.0 ? uAlpha : 1.0);
  }

  if (uUnlit) {
    fragColor = color;
    return;
  }

  vec3 norm = normalize(length(vNormal) > 0.0001 ? vNormal : vec3(0.0, 0.0, 1.0));
  vec3 viewDir = normalize(uCameraPos - vWorldPos);
  vec3 sunDir = normalize(length(uSunDir) > 0.0001 ? uSunDir : vec3(0.45, -0.55, 0.7));
  vec3 sunCol = uUseAtmosphere ? uSunColor : vec3(1.0, 0.96, 0.88);
  float sunInt = uUseAtmosphere ? max(uSunIntensity, 0.0) : 0.72;
  vec3 skyCol = uUseAtmosphere ? uSkyColor : vec3(0.56, 0.62, 0.72);
  vec3 groundCol = uUseAtmosphere ? uGroundColor : vec3(0.38, 0.36, 0.4);

  // Hemisphere ambient + sun directional + rim light for clear 3D readability
  float hemi = clamp(norm.z * 0.5 + 0.5, 0.0, 1.0);
  vec3 ambientLight = mix(groundCol, skyCol, hemi) * 0.68;
  float sunDiff = max(dot(norm, sunDir), 0.0);
  float fillDiff = max(dot(norm, normalize(vec3(-0.6, 0.6, 0.5))), 0.0) * 0.22;
  vec3 lit = color.rgb * (ambientLight + sunCol * sunDiff * sunInt + fillDiff);

  if (uUseAtmosphere && uRimLightStrength > 0.001) {
    float rim = pow(clamp(1.0 - max(dot(norm, viewDir), 0.0), 0.0, 1.0), 2.5);
    lit += uRimLightColor * rim * uRimLightStrength * 0.65;
  }

  // Map-editor lights (positions in tile/world space, colors 0..1)
  if (uUseLights) {
    for (int i = 0; i < 16; i++) {
      if (uLights[i].enabled < 0.5) continue;
      float lIntensity = uLights[i].intensity > 0.0 ? uLights[i].intensity : max(uLights[i].density, 0.0);
      if (uLights[i].lightType > 2.5) {
        // Ambient fill light
        lit += color.rgb * uLights[i].color * lIntensity * 0.5;
      } else if (uLights[i].lightType > 0.5 && uLights[i].lightType < 1.5) {
        // Directional light
        vec3 rawDir = length(uLights[i].direction) > 0.0001 ? -uLights[i].direction : uLights[i].position;
        vec3 dDir = normalize(length(rawDir) > 0.0001 ? rawDir : vec3(0.0, 0.0, 1.0));
        float dDiff = max(dot(norm, dDir), 0.0);
        lit += color.rgb * uLights[i].color * dDiff * lIntensity;
      } else {
        // Point (0) or Spot (2) light
        vec3 toLight = uLights[i].position - vWorldPos;
        float dist = length(toLight);
        vec3 ldir = toLight / max(dist, 0.0001);
        float atten = 1.0 / (1.0 + 0.14 * dist + 0.03 * dist * dist);
        float spotFactor = 1.0;
        if (uLights[i].lightType > 1.5) {
          vec3 spotDir = normalize(length(uLights[i].direction) > 0.0001 ? uLights[i].direction : vec3(0.0, 0.0, -1.0));
          float theta = dot(-ldir, spotDir);
          float cutoff = uLights[i].coneCos;
          spotFactor = smoothstep(cutoff, min(1.0, cutoff + 0.15), theta);
        }
        float diff = max(dot(norm, ldir), 0.0);
        vec3 halfVec = normalize(ldir + viewDir);
        float spec = diff > 0.0 ? pow(max(dot(norm, halfVec), 0.0), 28.0) : 0.0;
        lit += (color.rgb * diff + 0.25 * spec) * uLights[i].color * atten * spotFactor * lIntensity;
      }
    }
  }

  color.rgb = lit;

  // Height heatmap tint (subtle elevation contour visualization)
  if (uHeightHeatmap && abs(norm.z) > 0.5) {
    float hNorm = clamp((vPosition.z + 2.0) / 8.0, 0.0, 1.0);
    vec3 heatCol = mix(vec3(0.18, 0.52, 0.92), vec3(0.96, 0.42, 0.2), hNorm);
    color.rgb = mix(color.rgb, heatCol, 0.28);
  }

  // Atmospheric distance + height fog
  if (uUseAtmosphere && uFogDensity > 0.001) {
    float camDist = length(uCameraPos - vWorldPos);
    float heightFactor = exp(-max(vWorldPos.z, 0.0) * max(uFogHeightFalloff, 0.0));
    float fogAmount = 1.0 - exp(-camDist * uFogDensity * 0.035 * heightFactor);
    color.rgb = mix(color.rgb, uFogColor, clamp(fogAmount, 0.0, 0.82));
  }

  // Hover highlight
  if (uIsHovered) {
    color.rgb = mix(color.rgb, vec3(1.0, 1.0, 0.5), 0.3);
  }

  // Grid lines (horizontal surfaces only so vertical walls/cliffs do not stripe dark)
  if (uShowGrid && abs(norm.z) > 0.5) {
    vec2 grid = fract(vPosition.xy);
    if (grid.x < 0.02 || grid.x > 0.98 || grid.y < 0.02 || grid.y > 0.98) {
      color.rgb = mix(color.rgb, vec3(0.16, 0.18, 0.24), 0.42);
    }
  }

  fragColor = color;
}
`;
