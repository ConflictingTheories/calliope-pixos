/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * 3D model mesh/texture caching, sprite preview billboard rendering, and
 * object/submesh world transform helpers for `UnifiedViewportRenderer`.
 */

import {
  create as createMat4,
  create3 as createMat3,
  translate as translateMat4,
  rotate as rotateMat4,
  normalFromMat4,
} from '../../../utils/math/matrix4.js';
import { getEffectiveCellTopZ } from './ViewportMeshBuilder.js';
import { bindScratchTriangleBuffers, renderDebugMarker } from '../../debug/DebugOverlayRenderer.js';

export const IDENTITY_4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export const IDENTITY_3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

const DEG_TO_RAD = Math.PI / 180;
const _modelMatScratch = createMat4();
const _subModelMatScratch = createMat4();
const _normalMatScratch = createMat3();

/** Bounded GPU caches: long editing sessions must not accumulate VRAM per mesh/texture. */
export const MODEL_BUFFER_CACHE_LIMIT = 64;
export const MODEL_TEXTURE_CACHE_LIMIT = 64;

/**
 * Reads a Map entry and refreshes its LRU recency (Maps iterate in insertion order).
 * @param {Map<any, any>} map
 * @param {any} key
 * @returns {any}
 */
function touchLru(map, key) {
  const value = map.get(key);
  if (value === undefined) return undefined;
  map.delete(key);
  map.set(key, value);
  return value;
}

/**
 * Evicts least-recently-used entries past `limit`, disposing their GPU resources.
 * @param {Map<any, any>} map
 * @param {number} limit
 * @param {(entry: any) => void} dispose
 */
function evictLru(map, limit, dispose) {
  while (map.size > limit) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    const entry = map.get(oldestKey);
    map.delete(oldestKey);
    try {
      dispose(entry);
    } catch {
      // ignore GL teardown errors on lost contexts
    }
  }
}

const FACING_TO_DIR = {
  Down: 'S',
  Up: 'N',
  Left: 'W',
  Right: 'E',
  S: 'S',
  N: 'N',
  E: 'E',
  W: 'W',
  SE: 'SE',
  SW: 'SW',
  NE: 'NE',
  NW: 'NW',
};

/**
 * Returns cached WebGL position/normal/uv buffers for a parsed 3D model mesh.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Record<string, any>} mesh
 * @returns {Record<string, any>}
 */
export function getModelGlBuffers(state, gl, mesh) {
  if (!state.modelBuffers) state.modelBuffers = new Map();
  const cached = touchLru(state.modelBuffers, mesh);
  if (cached && cached.positionsRef === mesh.positions) return cached;
  if (cached) {
    if (cached.position) gl.deleteBuffer(cached.position);
    if (cached.normal) gl.deleteBuffer(cached.normal);
    if (cached.uv) gl.deleteBuffer(cached.uv);
  }

  const position = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, position);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);

  const normal = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, normal);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);

  const uv = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, uv);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    mesh.uvs || new Float32Array((mesh.vertexCount || 0) * 2),
    gl.STATIC_DRAW
  );

  const entry = { position, normal, uv, wireframe: null, positionsRef: mesh.positions };
  state.modelBuffers.set(mesh, entry);
  evictLru(state.modelBuffers, MODEL_BUFFER_CACHE_LIMIT, mb => {
    if (mb.position) gl.deleteBuffer(mb.position);
    if (mb.normal) gl.deleteBuffer(mb.normal);
    if (mb.uv) gl.deleteBuffer(mb.uv);
    if (mb.wireframe) gl.deleteBuffer(mb.wireframe);
  });
  return entry;
}

/**
 * Builds a triangle-edge `LINES` vertex array (6 vertices per triangle) from a `TRIANGLES` position array.
 * @param {Float32Array} positions
 * @param {number} vertexCount
 * @returns {Float32Array}
 */
export function buildTriangleWireframePositions(positions, vertexCount) {
  const triCount = Math.floor(vertexCount / 3);
  const out = new Float32Array(triCount * 6 * 3);
  for (let t = 0; t < triCount; t++) {
    const s = t * 9;
    const d = t * 18;
    // v0 -> v1
    out[d] = positions[s];
    out[d + 1] = positions[s + 1];
    out[d + 2] = positions[s + 2];
    out[d + 3] = positions[s + 3];
    out[d + 4] = positions[s + 4];
    out[d + 5] = positions[s + 5];
    // v1 -> v2
    out[d + 6] = positions[s + 3];
    out[d + 7] = positions[s + 4];
    out[d + 8] = positions[s + 5];
    out[d + 9] = positions[s + 6];
    out[d + 10] = positions[s + 7];
    out[d + 11] = positions[s + 8];
    // v2 -> v0
    out[d + 12] = positions[s + 6];
    out[d + 13] = positions[s + 7];
    out[d + 14] = positions[s + 8];
    out[d + 15] = positions[s];
    out[d + 16] = positions[s + 1];
    out[d + 17] = positions[s + 2];
  }
  return out;
}

/**
 * Lazily loads and caches a WebGLTexture for a 3D model submesh or sprite data URL.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {string} dataUrl
 * @param {Function} [onLoaded]
 * @param {{ nearest?: boolean }} [options]
 * @returns {WebGLTexture|null}
 */
export function getOrLoadModelTexture(state, gl, dataUrl, onLoaded, { nearest = false } = {}) {
  if (!dataUrl || typeof Image === 'undefined') return null;
  if (!state.modelTextures) state.modelTextures = new Map();
  const cached = touchLru(state.modelTextures, dataUrl);
  if (cached) return cached.texture || null;
  const entry = { status: 'loading', texture: null };
  state.modelTextures.set(dataUrl, entry);
  evictLru(state.modelTextures, MODEL_TEXTURE_CACHE_LIMIT, mt => {
    if (mt?.texture) gl.deleteTexture(mt.texture);
  });
  const img = new Image();
  img.onload = () => {
    if (state.gl !== gl) return;
    // The entry may have been LRU-evicted while the image was decoding.
    if (state.modelTextures?.get(dataUrl) !== entry) return;
    const tex = gl.createTexture();
    gl.activeTexture?.(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei?.(gl.UNPACK_FLIP_Y_WEBGL, false);
    const isWebGL2 =
      typeof globalThis.WebGL2RenderingContext !== 'undefined' &&
      gl instanceof globalThis.WebGL2RenderingContext;
    const isPot = n => n > 0 && (n & (n - 1)) === 0;
    const canRepeat =
      !nearest &&
      (isWebGL2 ||
        (isPot(img.naturalWidth || img.width) && isPot(img.naturalHeight || img.height)));
    const wrap = canRepeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    entry.texture = tex;
    entry.status = 'ready';
    onLoaded?.();
  };
  img.onerror = () => {
    if (state.modelTextures?.get(dataUrl) === entry) {
      state.modelTextures.delete(dataUrl);
    }
  };
  img.src = dataUrl;
  return null;
}

/**
 * Resolves a placed object's world Z elevation: uses explicit `obj.pos[2]` when
 * numeric, or snaps to the terrain cell top Z (matching `ModelObject.onLoadFromZip()`).
 * @param {Record<string, any>} obj
 * @param {Record<string, any>|null} scene
 * @returns {number}
 */
export function resolveObjectWorldZ(obj, scene) {
  const rawZ = Array.isArray(obj?.pos) ? obj.pos[2] : undefined;
  if (typeof rawZ === 'number' && Number.isFinite(rawZ)) return rawZ;
  if (!scene?.cells?.length) return 0;
  const x = Array.isArray(obj?.pos) ? Number(obj.pos[0]) || 0 : 0;
  const y = Array.isArray(obj?.pos) ? Number(obj.pos[1]) || 0 : 0;
  const topZ = getEffectiveCellTopZ(
    scene.cells,
    scene.heights,
    scene.tiles,
    scene.geometry,
    Math.floor(x),
    Math.floor(y)
  );
  return topZ <= -1.99 ? 0 : topZ;
}

/**
 * Renders a placed sprite (or sprite-backed object) as a textured camera-facing
 * billboard quad in the editor viewport. Returns `false` if the texture is not
 * available/loaded yet so the caller falls back to the visible cube token marker.
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Record<string, any>} info
 * @param {Record<string, any>} entity
 * @param {Record<string, any>} spritePreview
 * @param {boolean} isSelected
 * @param {boolean} isHovered
 * @param {Float32Array|number[]} viewMatrix
 * @param {Record<string, any>} scene
 * @param {Record<string, any>} [options]
 * @returns {boolean}
 */
export function renderSpritePreviewBillboard(
  state,
  gl,
  info,
  entity,
  spritePreview,
  isSelected,
  isHovered,
  viewMatrix,
  scene,
  options
) {
  if (!spritePreview?.textureDataUrl) return false;
  const texturesEnabled = scene?.texturesEnabled !== false;
  const wireframeEnabled = Boolean(scene?.wireframeEnabled);

  const tex = getOrLoadModelTexture(
    state,
    gl,
    spritePreview.textureDataUrl,
    options?.onTextureLoaded || scene?.onTextureLoaded,
    { nearest: true }
  );
  if (!tex && !wireframeEnabled) return false;

  const x = (Array.isArray(entity?.pos) ? Number(entity.pos[0]) || 0 : 0) + 0.5;
  const y = (Array.isArray(entity?.pos) ? Number(entity.pos[1]) || 0 : 0) + 0.5;
  const z = resolveObjectWorldZ(entity, scene);

  const defScale = Array.isArray(spritePreview.scale) ? spritePreview.scale : [1, 1, 1];
  const entScale = Array.isArray(entity?.scale)
    ? entity.scale
    : typeof entity?.scale === 'number'
      ? [entity.scale, entity.scale, entity.scale]
      : [1, 1, 1];
  const sx = (Number(defScale[0]) || 1) * (Number(entScale[0]) || 1);
  const sz =
    (Number(defScale[2]) || Number(defScale[1]) || 1) *
    (Number(entScale[2]) || Number(entScale[1]) || 1);
  const aspect = Number.isFinite(spritePreview.aspectRatio) ? spritePreview.aspectRatio : 1.0;
  const worldSize = Array.isArray(spritePreview.worldSize) ? spritePreview.worldSize : null;
  const baseH =
    worldSize && Number.isFinite(Number(worldSize[1])) && Number(worldSize[1]) > 0
      ? Number(worldSize[1])
      : 1.15;
  const quadH = Math.max(0.4, Math.min(4.5, baseH * sz));
  const halfW =
    worldSize && Number.isFinite(Number(worldSize[0])) && Number(worldSize[0]) > 0
      ? Math.max(0.35, Math.min(4.5, Number(worldSize[0]) * sx)) / 2
      : (quadH * aspect * Math.max(0.35, Math.min(4.0, sx))) / 2;

  let rx =
    Array.isArray(viewMatrix) || ArrayBuffer.isView(viewMatrix) ? Number(viewMatrix[0]) || 1 : 1;
  let ry =
    Array.isArray(viewMatrix) || ArrayBuffer.isView(viewMatrix) ? Number(viewMatrix[4]) || 0 : 0;
  const rLen = Math.hypot(rx, ry);
  if (rLen > 1e-4) {
    rx /= rLen;
    ry /= rLen;
  } else {
    rx = 1;
    ry = 0;
  }
  const nx = ry;
  const ny = -rx;

  const dirKey = FACING_TO_DIR[entity?.facing] || 'S';
  const uv = (Array.isArray(entity?.uv) && entity.uv.length === 4 ? entity.uv : null) ||
    spritePreview.uvByDir?.[dirKey] ||
    spritePreview.defaultUv || [0, 0, 1, 1];
  const [u0, v0, u1, v1] = uv;

  const bl = [x - rx * halfW, y - ry * halfW, z];
  const br = [x + rx * halfW, y + ry * halfW, z];
  const tr = [x + rx * halfW, y + ry * halfW, z + quadH];
  const tl = [x - rx * halfW, y - ry * halfW, z + quadH];

  const scratch = state.scratch;
  if (wireframeEnabled) {
    const edges = [bl, br, br, tr, tr, tl, tl, bl];
    for (let i = 0; i < edges.length; i++) {
      scratch.positions[i * 3] = edges[i][0];
      scratch.positions[i * 3 + 1] = edges[i][1];
      scratch.positions[i * 3 + 2] = edges[i][2];
      scratch.normals[i * 3] = nx;
      scratch.normals[i * 3 + 1] = ny;
      scratch.normals[i * 3 + 2] = 0.25;
      scratch.uvs[i * 2] = 0;
      scratch.uvs[i * 2 + 1] = 0;
    }
    if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
    if (info.uUnlit) gl.uniform1f(info.uUnlit, 1.0);
    if (info.uDiffuse) {
      if (isSelected) gl.uniform3f?.(info.uDiffuse, 1.0, 0.9, 0.35);
      else if (isHovered) gl.uniform3f?.(info.uDiffuse, 0.48, 0.94, 1.0);
      else gl.uniform3f?.(info.uDiffuse, 0.37, 0.9, 0.6);
    }
    bindScratchTriangleBuffers(
      state,
      gl,
      info,
      scratch.positions.subarray(0, 24),
      scratch.normals.subarray(0, 24),
      scratch.uvs.subarray(0, 16)
    );
    gl.drawArrays(gl.LINES, 0, 8);
    if (info.uUnlit) gl.uniform1f(info.uUnlit, 0.0);
    return true;
  }

  if (isSelected || isHovered) {
    renderDebugMarker(
      state,
      gl,
      info,
      [x - 0.5, y - 0.5, z + 0.015],
      isSelected ? [1.0, 0.88, 0.28] : [0.35, 0.88, 1.0],
      {
        size: 0.78,
        height: 0.04,
        alpha: isSelected ? 0.85 : 0.65,
        unlit: true,
      }
    );
  }

  const verts = [
    [bl, u0, v1],
    [br, u1, v1],
    [tr, u1, v0],
    [bl, u0, v1],
    [tr, u1, v0],
    [tl, u0, v0],
  ];
  for (let i = 0; i < 6; i++) {
    const [p, u, v] = verts[i];
    scratch.positions[i * 3] = p[0];
    scratch.positions[i * 3 + 1] = p[1];
    scratch.positions[i * 3 + 2] = p[2];
    scratch.normals[i * 3] = nx;
    scratch.normals[i * 3 + 1] = ny;
    scratch.normals[i * 3 + 2] = 0.35;
    scratch.uvs[i * 2] = u;
    scratch.uvs[i * 2 + 1] = v;
  }

  if (info.uModelMatrix) gl.uniformMatrix4fv(info.uModelMatrix, false, IDENTITY_4);
  if (info.uNormalMatrix) gl.uniformMatrix3fv?.(info.uNormalMatrix, false, IDENTITY_3);
  if (info.scale) gl.uniform3f(info.scale, 1.0, 1.0, 1.0);
  if (info.uIsBillboard) gl.uniform1f(info.uIsBillboard, 1.0);
  if (info.uUnlit) gl.uniform1f(info.uUnlit, 0.0);
  if (info.colorMultiplier) gl.uniform4f?.(info.colorMultiplier, 1.0, 1.0, 1.0, 1.0);

  if (texturesEnabled && tex) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (info.uSampler) gl.uniform1i(info.uSampler, 0);
    if (info.useSampler) gl.uniform1f(info.useSampler, 1.0);
    if (info.uDiffuse) {
      if (isSelected) gl.uniform3f?.(info.uDiffuse, 1.0, 0.94, 0.58);
      else if (isHovered) gl.uniform3f?.(info.uDiffuse, 0.72, 0.96, 1.0);
      else gl.uniform3f?.(info.uDiffuse, 1.0, 1.0, 1.0);
    }
  } else {
    if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
    if (info.uDiffuse) {
      if (isSelected) gl.uniform3f?.(info.uDiffuse, 1.0, 0.9, 0.35);
      else if (isHovered) gl.uniform3f?.(info.uDiffuse, 0.48, 0.92, 1.0);
      else gl.uniform3f?.(info.uDiffuse, 0.72, 0.74, 0.78);
    }
  }

  bindScratchTriangleBuffers(
    state,
    gl,
    info,
    scratch.positions.subarray(0, 18),
    scratch.normals.subarray(0, 18),
    scratch.uvs.subarray(0, 12)
  );
  gl.drawArrays(gl.TRIANGLES, 0, 6);

  if (info.uIsBillboard) gl.uniform1f(info.uIsBillboard, 0.0);
  if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
  if (state.texture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.texture);
  }
  return true;
}

/**
 * Builds the canonical object-level model matrix, base scale, and optional glTF
 * evaluated animation pose map matching `ModelObject.draw()` + `drawGLTF()`.
 * @param {Record<string, any>} obj
 * @param {Record<string, any>} mesh
 * @param {Function} [evaluateAnimation]
 * @param {Record<string, any>|null} [scene=null]
 * @param {number|null} [frameTimeSec=null] deterministic clock (seconds); falls back to wall clock
 * @returns {{ modelMatrix: Float32Array, baseScale: [number, number, number], poseMap: Map<number, any>|null }}
 */
export function buildModelWorldTransform(
  obj,
  mesh,
  evaluateAnimation,
  scene = null,
  frameTimeSec = null
) {
  const x = Array.isArray(obj?.pos) ? Number(obj.pos[0]) || 0 : 0;
  const y = Array.isArray(obj?.pos) ? Number(obj.pos[1]) || 0 : 0;
  const z = resolveObjectWorldZ(obj, scene);
  const norm = Number.isFinite(mesh.normScale) && mesh.normScale > 0 ? mesh.normScale : 1;

  const scaleArr = Array.isArray(obj.scale)
    ? obj.scale
    : typeof obj.scale === 'number'
      ? [obj.scale, obj.scale, obj.scale]
      : [1, 1, 1];
  const sx = norm * (Number(scaleArr[0]) || 1);
  const sy = norm * (Number(scaleArr[1]) || 1);
  const sz = norm * (Number(scaleArr[2]) || 1);

  const modelMat = _modelMatScratch;
  for (let i = 0; i < 16; i++) modelMat[i] = IDENTITY_4[i];

  // Match ModelObject.draw(): drawOffset (0.5, 0.5, 0) + world pos
  translateMat4(modelMat, modelMat, [0.5, 0.5, 0]);
  translateMat4(modelMat, modelMat, [x, y, z]);

  const isYUp = mesh.modelSpace === 'y-up';
  if (isYUp) {
    // Canonical Y-up model space -> Z-up world space (identical to ModelObject.draw)
    rotateMat4(modelMat, modelMat, 90 * DEG_TO_RAD, [1, 0, 0]);
  }

  const rotDeg = Array.isArray(obj.rotation)
    ? obj.rotation
    : typeof obj.rotation === 'number' && Number.isFinite(obj.rotation)
      ? isYUp
        ? [0, obj.rotation, 0]
        : [0, 0, obj.rotation]
      : obj.rotation && typeof obj.rotation === 'object'
        ? [obj.rotation.x ?? 0, obj.rotation.y ?? 0, obj.rotation.z ?? 0]
        : [0, 0, 0];
  const rx = Number(rotDeg[0]) || 0;
  let ry = Number(rotDeg[1]) || 0;
  let rz = Number(rotDeg[2]) || 0;

  // Apply facing yaw only when no explicit rotation is authored (matches ModelObject.draw)
  const hasExplicitRotation = Math.abs(rx) > 1e-4 || Math.abs(ry) > 1e-4 || Math.abs(rz) > 1e-4;
  if (!hasExplicitRotation) {
    const facingYawDeg =
      obj.facing === 'Up' ? 180 : obj.facing === 'Left' ? -90 : obj.facing === 'Right' ? 90 : 0;
    if (isYUp) ry += facingYawDeg;
    else rz += facingYawDeg;
  }

  if (rx) rotateMat4(modelMat, modelMat, rx * DEG_TO_RAD, [1, 0, 0]);
  if (ry) rotateMat4(modelMat, modelMat, ry * DEG_TO_RAD, [0, 1, 0]);
  if (rz) rotateMat4(modelMat, modelMat, rz * DEG_TO_RAD, [0, 0, 1]);

  let poseMap = null;
  if (
    typeof evaluateAnimation === 'function' &&
    mesh.animations?.length > 0 &&
    (obj.animation || obj.animationAutoplay !== false)
  ) {
    const speed = typeof obj.animationSpeed === 'number' ? obj.animationSpeed : 1;
    const timeSec =
      (Number.isFinite(frameTimeSec)
        ? frameTimeSec
        : (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000) * speed;
    const pose = evaluateAnimation(
      mesh.animations,
      mesh.nodes,
      obj.animation || 0,
      timeSec,
      obj.animationLoop !== false
    );
    if (pose instanceof Map) poseMap = pose;
  }

  return { modelMatrix: modelMat, baseScale: [sx, sy, sz], poseMap };
}

/**
 * Applies per-mesh glTF ownerNode (or animated node) TRS onto a copy of `baseModelMat`,
 * matching `ModelObject.drawGLTF()` so static & animated glTF node scales/offsets match Console.
 * @param {Float32Array} baseModelMat
 * @param {[number, number, number]} baseScale
 * @param {Record<string, any>} mesh
 * @param {Record<string, any>} sub
 * @param {Map<number, any>|null} poseMap
 * @returns {{ modelMatrix: Float32Array, effScale: [number, number, number] }}
 */
export function resolveSubmeshTransform(baseModelMat, baseScale, mesh, sub, poseMap) {
  const nodes = Array.isArray(mesh?.nodes) ? mesh.nodes : null;
  const ownerNode =
    nodes && sub?.meshIndex !== undefined ? nodes.find(n => n?.mesh === sub.meshIndex) : null;
  const animTrs = ownerNode && poseMap ? poseMap.get(ownerNode.index) : null;
  const trs = animTrs || ownerNode || null;
  if (!trs) {
    return { modelMatrix: baseModelMat, effScale: baseScale };
  }
  const subMat = _subModelMatScratch;
  for (let i = 0; i < 16; i++) subMat[i] = baseModelMat[i];
  let sx = baseScale[0];
  let sy = baseScale[1];
  let sz = baseScale[2];
  if (trs.translation && (trs.translation[0] || trs.translation[1] || trs.translation[2])) {
    translateMat4(subMat, subMat, trs.translation);
  }
  if (trs.rotation && trs.rotation.length === 4) {
    const [qx = 0, qy = 0, qz = 0, qw = 1] = trs.rotation;
    const clampedW = Math.max(-1, Math.min(1, qw));
    const angle = 2 * Math.acos(clampedW);
    const s = Math.sqrt(Math.max(0, 1 - clampedW * clampedW));
    if (angle > 1e-5 && s > 1e-5) {
      rotateMat4(subMat, subMat, angle, [qx / s, qy / s, qz / s]);
    }
  }
  if (trs.scale && trs.scale.length === 3) {
    sx *= Number(trs.scale[0]) || 1;
    sy *= Number(trs.scale[1]) || 1;
    sz *= Number(trs.scale[2]) || 1;
  }
  return { modelMatrix: subMat, effScale: [sx, sy, sz] };
}

/**
 * Renders a placed 3D model preview mesh (solid textured or wireframe).
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Record<string, any>} info
 * @param {Record<string, any>} obj
 * @param {Record<string, any>} mesh
 * @param {boolean} isSelected
 * @param {boolean} isHovered
 * @param {Function} [evaluateAnimation]
 * @param {Record<string, any>} scene
 * @param {Record<string, any>} [options]
 */
export function renderModelPreviewMesh(
  state,
  gl,
  info,
  obj,
  mesh,
  isSelected,
  isHovered,
  evaluateAnimation,
  scene,
  options
) {
  const vCount = mesh?.vertexCount || 0;
  if (!vCount || !mesh.positions) return;

  const texturesEnabled = scene?.texturesEnabled !== false;
  const wireframeEnabled = Boolean(scene?.wireframeEnabled);

  const {
    modelMatrix: baseModelMat,
    baseScale,
    poseMap,
  } = buildModelWorldTransform(
    obj,
    mesh,
    evaluateAnimation,
    scene,
    Number.isFinite(options?.frameTimeSec) ? options.frameTimeSec : null
  );
  const buffers = getModelGlBuffers(state, gl, mesh);

  if (wireframeEnabled) {
    if (!buffers.wireframe) {
      buffers.wireframe = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.wireframe);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        buildTriangleWireframePositions(mesh.positions, vCount),
        gl.STATIC_DRAW
      );
    }
    if (info.aVertexPosition !== -1) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.wireframe);
      gl.enableVertexAttribArray(info.aVertexPosition);
      gl.vertexAttribPointer(info.aVertexPosition, 3, gl.FLOAT, false, 0, 0);
    }
    if (info.aVertexNormal !== -1) {
      gl.disableVertexAttribArray?.(info.aVertexNormal);
      gl.vertexAttrib3f?.(info.aVertexNormal, 0, 0, 1);
    }
    if (info.aTextureCoord !== -1) {
      gl.disableVertexAttribArray?.(info.aTextureCoord);
      gl.vertexAttrib2f?.(info.aTextureCoord, 0, 0);
    }
  } else {
    if (info.aVertexPosition !== -1) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
      gl.enableVertexAttribArray(info.aVertexPosition);
      gl.vertexAttribPointer(info.aVertexPosition, 3, gl.FLOAT, false, 0, 0);
    }
    if (info.aVertexNormal !== -1) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.normal);
      gl.enableVertexAttribArray(info.aVertexNormal);
      gl.vertexAttribPointer(info.aVertexNormal, 3, gl.FLOAT, false, 0, 0);
    }
    if (info.aTextureCoord !== -1) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.uv);
      gl.enableVertexAttribArray(info.aTextureCoord);
      gl.vertexAttribPointer(info.aTextureCoord, 2, gl.FLOAT, false, 0, 0);
    }
  }

  if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
  if (info.useDiffuse) gl.uniform1f(info.useDiffuse, 0.0);
  if (info.colorMultiplier) gl.uniform4f?.(info.colorMultiplier, 1.0, 1.0, 1.0, 1.0);
  if (info.uUnlit) gl.uniform1f(info.uUnlit, wireframeEnabled ? 1.0 : 0.0);

  const submeshes =
    Array.isArray(mesh.submeshes) && mesh.submeshes.length > 0
      ? mesh.submeshes
      : [{ start: 0, count: vCount, baseColor: mesh.baseColor }];

  let boundModelTex = false;
  for (const sub of submeshes) {
    const { modelMatrix, effScale } = resolveSubmeshTransform(
      baseModelMat,
      baseScale,
      mesh,
      sub,
      poseMap
    );
    if (info.uModelMatrix) gl.uniformMatrix4fv(info.uModelMatrix, false, modelMatrix);
    if (info.uNormalMatrix) {
      const nm = normalFromMat4(_normalMatScratch, modelMatrix) || IDENTITY_3;
      gl.uniformMatrix3fv?.(info.uNormalMatrix, false, nm);
    }
    if (info.scale) gl.uniform3f(info.scale, effScale[0], effScale[1], effScale[2]);

    const modelTex =
      texturesEnabled && !wireframeEnabled && sub.textureDataUrl
        ? getOrLoadModelTexture(
            state,
            gl,
            sub.textureDataUrl,
            options?.onTextureLoaded || scene?.onTextureLoaded
          )
        : null;

    if (modelTex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, modelTex);
      if (info.uSampler) gl.uniform1i(info.uSampler, 0);
      if (info.useSampler) gl.uniform1f(info.useSampler, 1.0);
      boundModelTex = true;
      const tint = isSelected
        ? [1.0, 0.92, 0.45]
        : isHovered
          ? [0.68, 0.95, 1.0]
          : sub.baseColor
            ? [sub.baseColor[0] ?? 1.0, sub.baseColor[1] ?? 1.0, sub.baseColor[2] ?? 1.0]
            : [1.0, 1.0, 1.0];
      if (info.uDiffuse) gl.uniform3f?.(info.uDiffuse, tint[0], tint[1], tint[2]);
    } else {
      if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
      const expectsTexture = texturesEnabled && Boolean(sub.textureDataUrl || sub.textureUri);
      const color = isSelected
        ? [1.0, 0.9, 0.35]
        : isHovered
          ? [0.48, 0.92, 1.0]
          : wireframeEnabled
            ? [0.95, 0.72, 0.25]
            : expectsTexture
              ? [0.42, 0.42, 0.46]
              : sub.baseColor
                ? [sub.baseColor[0] ?? 0.7, sub.baseColor[1] ?? 0.7, sub.baseColor[2] ?? 0.7]
                : [0.7, 0.7, 0.7];
      if (info.uDiffuse) gl.uniform3f?.(info.uDiffuse, color[0], color[1], color[2]);
    }
    const spec = Array.isArray(sub.specular) ? sub.specular : [0.15, 0.15, 0.18];
    const specExp = Number.isFinite(sub.specularExponent) ? sub.specularExponent : 16.0;
    if (info.uSpecular) gl.uniform3f?.(info.uSpecular, spec[0], spec[1], spec[2]);
    if (info.uSpecularExponent) gl.uniform1f?.(info.uSpecularExponent, specExp);
    if (wireframeEnabled) {
      gl.drawArrays(gl.LINES, sub.start * 2, sub.count * 2);
    } else {
      gl.drawArrays(gl.TRIANGLES, sub.start, sub.count);
    }
  }

  // Restore canonical atlas texture, identity model/scale/specular state for subsequent draws
  if (boundModelTex && state.texture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.texture);
  }
  if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
  if (info.uUnlit) gl.uniform1f(info.uUnlit, 0.0);
  if (info.uModelMatrix) gl.uniformMatrix4fv(info.uModelMatrix, false, IDENTITY_4);
  if (info.uNormalMatrix) gl.uniformMatrix3fv?.(info.uNormalMatrix, false, IDENTITY_3);
  if (info.scale) gl.uniform3f(info.scale, 1.0, 1.0, 1.0);
  if (info.uSpecular) gl.uniform3f?.(info.uSpecular, 0.18, 0.18, 0.18);
  if (info.uSpecularExponent) gl.uniform1f?.(info.uSpecularExponent, 24.0);
}

/**
 * Renders 3D camera-facing billboard particles directly inside the WebGL2 scene
 * (depth-tested against terrain and actors, non-depth-writing, with optional
 * additive blending so HDR bloom and fog apply naturally).
 * @param {Record<string, any>} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Record<string, any>} info
 * @param {Array<{ pos: [number, number, number], size?: number, color?: [number, number, number], alpha?: number, additive?: boolean }>} particles
 * @param {Float32Array|number[]} viewMatrix
 */
export function renderViewportParticles3D(state, gl, info, particles, viewMatrix) {
  if (!Array.isArray(particles) || particles.length === 0 || !state?.scratch) return;

  const hasMat = Array.isArray(viewMatrix) || ArrayBuffer.isView(viewMatrix);
  let rx = hasMat ? Number(viewMatrix[0]) || 1 : 1;
  let ry = hasMat ? Number(viewMatrix[4]) || 0 : 0;
  let rz = hasMat ? Number(viewMatrix[8]) || 0 : 0;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  rx /= rLen;
  ry /= rLen;
  rz /= rLen;

  let ux = hasMat ? Number(viewMatrix[1]) || 0 : 0;
  let uy = hasMat ? Number(viewMatrix[5]) || 0 : 0;
  let uz = hasMat ? Number(viewMatrix[9]) || 1 : 1;
  const uLen = Math.hypot(ux, uy, uz) || 1;
  ux /= uLen;
  uy /= uLen;
  uz /= uLen;

  if (info.uModelMatrix) gl.uniformMatrix4fv(info.uModelMatrix, false, IDENTITY_4);
  if (info.uNormalMatrix) gl.uniformMatrix3fv?.(info.uNormalMatrix, false, IDENTITY_3);
  if (info.scale) gl.uniform3f(info.scale, 1.0, 1.0, 1.0);
  if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
  if (info.uIsBillboard) gl.uniform1f(info.uIsBillboard, 1.0);
  if (info.uUnlit) gl.uniform1f(info.uUnlit, 1.0);

  gl.depthMask?.(false);
  const scratch = state.scratch;
  const SRC_ALPHA = gl.SRC_ALPHA ?? 770;
  const ONE = gl.ONE ?? 1;
  const ONE_MINUS_SRC_ALPHA = gl.ONE_MINUS_SRC_ALPHA ?? 771;
  let currentAdditive = false;

  for (let p = 0; p < particles.length; p++) {
    const pt = particles[p];
    if (!pt || !Array.isArray(pt.pos)) continue;
    const alpha = Math.max(0, Math.min(1, Number(pt.alpha ?? 1)));
    if (alpha <= 0.005) continue;
    const half = Math.max(0.02, Number(pt.size ?? 0.14) * 0.5);
    const cx = Number(pt.pos[0]) || 0;
    const cy = Number(pt.pos[1]) || 0;
    const cz = Number(pt.pos[2]) || 0;
    const col = Array.isArray(pt.color) ? pt.color : [1, 0.9, 0.4];

    const wantAdditive = Boolean(pt.additive);
    if (wantAdditive !== currentAdditive) {
      gl.blendFunc?.(SRC_ALPHA, wantAdditive ? ONE : ONE_MINUS_SRC_ALPHA);
      currentAdditive = wantAdditive;
    }

    const bl = [cx - rx * half - ux * half, cy - ry * half - uy * half, cz - rz * half - uz * half];
    const br = [cx + rx * half - ux * half, cy + ry * half - uy * half, cz + rz * half - uz * half];
    const tr = [cx + rx * half + ux * half, cy + ry * half + uy * half, cz + rz * half + uz * half];
    const tl = [cx - rx * half + ux * half, cy - ry * half + uy * half, cz - rz * half + uz * half];
    const verts = [bl, br, tr, bl, tr, tl];

    for (let i = 0; i < 6; i++) {
      scratch.positions[i * 3] = verts[i][0];
      scratch.positions[i * 3 + 1] = verts[i][1];
      scratch.positions[i * 3 + 2] = verts[i][2];
      scratch.normals[i * 3] = 0;
      scratch.normals[i * 3 + 1] = 0;
      scratch.normals[i * 3 + 2] = 1;
      scratch.uvs[i * 2] = 0;
      scratch.uvs[i * 2 + 1] = 0;
    }

    if (info.uDiffuse) gl.uniform3f?.(info.uDiffuse, col[0] ?? 1, col[1] ?? 1, col[2] ?? 1);
    if (info.colorMultiplier) gl.uniform4f?.(info.colorMultiplier, 1.0, 1.0, 1.0, alpha);

    bindScratchTriangleBuffers(
      state,
      gl,
      info,
      scratch.positions.subarray(0, 18),
      scratch.normals.subarray(0, 18),
      scratch.uvs.subarray(0, 12)
    );
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  if (currentAdditive) {
    gl.blendFunc?.(SRC_ALPHA, ONE_MINUS_SRC_ALPHA);
  }
  gl.depthMask?.(true);
  if (info.colorMultiplier) gl.uniform4f?.(info.colorMultiplier, 1.0, 1.0, 1.0, 1.0);
  if (info.uIsBillboard) gl.uniform1f(info.uIsBillboard, 0.0);
  if (info.uUnlit) gl.uniform1f(info.uUnlit, 0.0);
}
