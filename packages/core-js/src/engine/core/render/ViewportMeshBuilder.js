/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * ViewportMeshBuilder — Canonical static terrain, cliff-skirt, multi-level
 * structure mesh builder and ray-box cell picker shared between the runtime
 * engine and Studio Editor viewport.
 */

import {
  create,
  perspective,
  ortho,
  lookAt,
  translate,
  rotate,
  mul,
  invert,
} from '../../utils/math/matrix4.js';

const MIN_PITCH_RAD = (5 * Math.PI) / 180;
const MAX_PITCH_RAD = (82 * Math.PI) / 180;
const DEFAULT_PITCH_RAD = (42 * Math.PI) / 180;

/**
 * Build canonical camera projection/view matrices and world-space eye position
 * matching `RenderManager.initProjection()` + `CameraManager._rebuildViewMatrix()`.
 *
 * Coordinate convention (identical across Console, Studio Preview, and Map Viewport):
 *  - World +X projects RIGHT, +Y (increasing map row) projects DOWN (row 0 at top),
 *    and +Z (elevation) projects UP.
 *  - 3D mode applies PixoSpritz's clip-Y flip (`projectionMatrix[5] *= -1`) with
 *    `T(0, 0, -distance) * Rx(pitch) * Rz(yaw) * T(-center)` so nothing is mirrored.
 *  - `camera.angleX` is elevation above ground (radians); `pitch = pi/2 - angleX`.
 *  - `camera.angleY` is yaw around +Z (radians; 0 = facing North toward row 0).
 *
 * @param {Record<string, any>} camera
 * @param {'2D'|'3D'|string} viewMode
 * @param {number} viewportWidth
 * @param {number} viewportHeight
 * @returns {{ projectionMatrix: Float32Array, viewMatrix: Float32Array, cameraPos: [number, number, number], aspect: number }}
 */
export function buildViewportCameraMatrices(camera, viewMode, viewportWidth, viewportHeight) {
  const aspect = viewportWidth && viewportHeight ? viewportWidth / viewportHeight : 1;
  const centerX = Number.isFinite(camera?.centerX) ? camera.centerX : 8;
  const centerY = Number.isFinite(camera?.centerY) ? camera.centerY : 8;
  const centerZ = Number.isFinite(camera?.centerZ) ? camera.centerZ : 0;
  const distance = Number.isFinite(camera?.distance) ? Math.max(0.5, camera.distance) : 20;

  if (viewMode === '2D') {
    const size = distance * 0.5;
    const projectionMatrix = ortho(-size * aspect, size * aspect, size, -size, 0.1, 1000.0);
    const camZ = 200;
    const viewMatrix = lookAt([centerX, centerY, camZ], [centerX, centerY, 0], [0, 1, 0]);
    return {
      projectionMatrix,
      viewMatrix,
      cameraPos: [centerX, centerY, camZ],
      aspect,
    };
  }

  const fovDeg = Number.isFinite(camera?.fov) ? camera.fov : 45;
  const projectionMatrix = perspective((fovDeg * Math.PI) / 180, aspect, 0.1, 1000.0);
  // Canonical PixoSpritz clip-Y flip matching RenderManager.initProjection()
  projectionMatrix[5] *= -1;

  const rawPitch = Number.isFinite(camera?.angleX)
    ? Math.PI / 2 - camera.angleX
    : DEFAULT_PITCH_RAD;
  const pitchRad = Math.max(MIN_PITCH_RAD, Math.min(MAX_PITCH_RAD, rawPitch));
  const yawRad = Number.isFinite(camera?.angleY) ? camera.angleY : 0;
  const rollRad = Number.isFinite(camera?.roll) ? camera.roll : 0;

  const viewMatrix = create();
  if (Math.abs(rollRad) > 1e-6) {
    rotate(viewMatrix, viewMatrix, rollRad, [0, 0, 1]);
  }
  translate(viewMatrix, viewMatrix, [0, 0, -distance]);
  rotate(viewMatrix, viewMatrix, pitchRad, [1, 0, 0]);
  rotate(viewMatrix, viewMatrix, yawRad, [0, 0, 1]);
  translate(viewMatrix, viewMatrix, [-centerX, -centerY, -centerZ]);

  const camX = centerX + viewMatrix[2] * distance;
  const camY = centerY + viewMatrix[6] * distance;
  const camZ = centerZ + viewMatrix[10] * distance;

  return {
    projectionMatrix,
    viewMatrix,
    cameraPos: [camX, camY, camZ],
    aspect,
  };
}

/**
 * Project a 3D world-space coordinate `(wx, wy, wz)` through `projectionMatrix * viewMatrix`
 * into viewport percentage coordinates `{ x: [0..100], y: [0..100], visible: boolean }`.
 * @param {number} wx
 * @param {number} wy
 * @param {number} wz
 * @param {Float32Array|number[]} projectionMatrix
 * @param {Float32Array|number[]} viewMatrix
 * @returns {{ x: number, y: number, visible: boolean }|null}
 */
export function projectWorldToScreenPercent(wx, wy, wz, projectionMatrix, viewMatrix) {
  if (!projectionMatrix || !viewMatrix) return null;
  const vp = mul(projectionMatrix, viewMatrix);
  const cx = wx * vp[0] + wy * vp[4] + wz * vp[8] + vp[12];
  const cy = wx * vp[1] + wy * vp[5] + wz * vp[9] + vp[13];
  const cz = wx * vp[2] + wy * vp[6] + wz * vp[10] + vp[14];
  const cw = wx * vp[3] + wy * vp[7] + wz * vp[11] + vp[15];
  if (!Number.isFinite(cw) || Math.abs(cw) < 1e-5) return null;
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  const ndcZ = cz / cw;
  return {
    x: (ndcX * 0.5 + 0.5) * 100,
    y: (0.5 - ndcY * 0.5) * 100,
    visible: cw > 0 && ndcZ >= -1.1 && ndcZ <= 1.1,
  };
}

/**
 * True when a cell coordinate lies inside a row-major cells grid.
 * @param {Array<Array<*>>} cells
 * @param {number} x
 * @param {number} y
 * @returns {boolean}
 */
export function inBounds(cells, x, y) {
  return (
    Array.isArray(cells) &&
    y >= 0 &&
    y < cells.length &&
    Array.isArray(cells[y]) &&
    x >= 0 &&
    x < cells[y].length
  );
}

/**
 * Extract the tile key and optional inline elevation from either a string cell
 * ("FLOOR") or a tuple cell ([height, tileKey, geoFlags]).
 * @param {*} cell
 * @returns {{ tileType: string|null, inlineHeight: number|null }}
 */
export function extractCellTile(cell) {
  if (typeof cell === 'string') {
    return { tileType: cell, inlineHeight: null };
  }
  if (Array.isArray(cell)) {
    if (typeof cell[1] === 'string') {
      const h = typeof cell[0] === 'number' && !Number.isNaN(cell[0]) ? cell[0] : null;
      return { tileType: cell[1], inlineHeight: h };
    }
    if (typeof cell[0] === 'string') {
      const h = typeof cell[2] === 'number' && !Number.isNaN(cell[2]) ? cell[2] : null;
      return { tileType: cell[0], inlineHeight: h };
    }
  }
  return { tileType: null, inlineHeight: null };
}

/**
 * Compute UV rectangle for a texture cell in a tileset atlas.
 * @param {Record<string, any>} tileset
 * @param {string} name
 * @param {{ imageSize?: [number, number]|null, inset?: boolean }} [opts]
 * @returns {{ u0: number, v0: number, u1: number, v1: number }|null}
 */
export function textureCellUV(tileset, name, { imageSize = null, inset = false } = {}) {
  const pos = tileset?.textures?.[name];
  if (!Array.isArray(pos)) return null;
  const tileSize = Number(tileset?.tileSize) || 16;
  const sheet = Array.isArray(tileset?.sheetSize) ? tileset.sheetSize : [];
  const sheetW = Number(sheet[0]) || Number(imageSize?.[0]) || tileSize;
  const sheetH = Number(sheet[1]) || Number(imageSize?.[1]) || tileSize;
  const col = Number(pos[0]) || 0;
  const row = Number(pos[1]) || 0;
  const padU = inset ? 0.25 / sheetW : 0;
  const padV = inset ? 0.25 / sheetH : 0;
  return {
    u0: (col * tileSize) / sheetW + padU,
    v0: (row * tileSize) / sheetH + padV,
    u1: ((col + 1) * tileSize) / sheetW - padU,
    v1: ((row + 1) * tileSize) / sheetH - padV,
  };
}

/**
 * Grow scratch typed arrays exponentially when a mesh needs more vertices.
 * @param {{ scratch: { positions: Float32Array, normals: Float32Array, uvs: Float32Array, vertexCount: number } }} state
 * @param {number} requiredVerts
 */
export function ensureScratchCapacity(state, requiredVerts) {
  const scratch = state.scratch;
  const currentCap = scratch.positions.length / 3;
  const needsAoInit = !scratch.ao || scratch.ao.length < currentCap;
  const needsEmInit = !scratch.emissive || scratch.emissive.length < currentCap;
  if (requiredVerts <= currentCap && !needsAoInit && !needsEmInit) return;
  let nextCap = Math.max(currentCap || 36, 256);
  while (nextCap < requiredVerts) nextCap *= 2;
  const nextPositions = new Float32Array(nextCap * 3);
  const nextNormals = new Float32Array(nextCap * 3);
  const nextUvs = new Float32Array(nextCap * 2);
  const nextAo = new Float32Array(nextCap);
  nextAo.fill(1.0);
  const nextEmissive = new Float32Array(nextCap);
  const used = scratch.vertexCount || 0;
  if (used > 0) {
    nextPositions.set(scratch.positions.subarray(0, used * 3));
    nextNormals.set(scratch.normals.subarray(0, used * 3));
    nextUvs.set(scratch.uvs.subarray(0, used * 2));
    if (scratch.ao) nextAo.set(scratch.ao.subarray(0, Math.min(used, scratch.ao.length)));
    if (scratch.emissive) {
      nextEmissive.set(scratch.emissive.subarray(0, Math.min(used, scratch.emissive.length)));
    }
  }
  scratch.positions = nextPositions;
  scratch.normals = nextNormals;
  scratch.uvs = nextUvs;
  scratch.ao = nextAo;
  scratch.emissive = nextEmissive;
}

/**
 * Computes per-vertex top-surface ambient occlusion based on taller neighbors,
 * matching `ZoneMeshBuilder.computeTopVertexAO()` in the runtime engine.
 */
function computeViewportTopVertexAO(cells, heights, tiles, geometry, i, j, zTop) {
  const rows = cells.length;
  const cols = cells[0]?.length || 0;
  const sampleHigher = (ni, nj) => {
    if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) return 0;
    return getEffectiveCellTopZ(cells, heights, tiles, geometry, ni, nj) > zTop + 0.15 ? 1 : 0;
  };
  const n = sampleHigher(i, j + 1);
  const s = sampleHigher(i, j - 1);
  const e = sampleHigher(i + 1, j);
  const w = sampleHigher(i - 1, j);
  const ne = sampleHigher(i + 1, j + 1);
  const nw = sampleHigher(i - 1, j + 1);
  const se = sampleHigher(i + 1, j - 1);
  const sw = sampleHigher(i - 1, j - 1);
  const cornerAO = (a, b, d) => {
    const occ = a && b ? 3 : a + b + d;
    return 1.0 - occ * 0.13;
  };
  return {
    sw: cornerAO(s, w, sw),
    se: cornerAO(s, e, se),
    nw: cornerAO(n, w, nw),
    ne: cornerAO(n, e, ne),
  };
}

/**
 * Resolves per-tile emissive intensity [0..1+] matching `ZoneMeshBuilder.resolveEmissive()`.
 */
function resolveViewportEmissive(tileset, tileId, texId) {
  const meta =
    tileset?.tileMetadata?.[tileId]?.emissive ?? tileset?.tileMetadata?.[texId]?.emissive;
  if (typeof meta === 'number') return meta;
  const mapVal = tileset?.emissive?.[texId];
  if (typeof mapVal === 'number') return mapVal;
  const hasEmissiveMap = Boolean(
    tileset?.tileMetadata?.[tileId]?.emissiveMapSrc ||
    tileset?.tiles?.tileProperties?.[tileId]?.emissiveMapSrc
  );
  return hasEmissiveMap ? 1.0 : 0.0;
}

const GEOM_MAX_Z_CACHE = new WeakMap();

/**
 * Returns the maximum vertex Z coordinate in a named tile geometry (memoized per geometry object).
 * @param {Record<string, any>} geometry
 * @param {string} geomName
 * @returns {number}
 */
export function getGeometryMaxZ(geometry, geomName) {
  const geom = geometry?.[geomName];
  if (!geom || !Array.isArray(geom.vertices) || geom.vertices.length === 0) return 0;
  let cache = GEOM_MAX_Z_CACHE.get(geom);
  if (cache && cache.len === geom.vertices.length) {
    return cache.maxZ;
  }
  let maxZ = -Infinity;
  for (let t = 0; t < geom.vertices.length; t++) {
    const tri = geom.vertices[t];
    for (let j = 0; j < 3; j++) {
      const vz = Number(tri[j]?.[2]) || 0;
      if (vz > maxZ) maxZ = vz;
    }
  }
  const resolved = Number.isFinite(maxZ) ? maxZ : 0;
  GEOM_MAX_Z_CACHE.set(geom, { len: geom.vertices.length, maxZ: resolved });
  return resolved;
}

/**
 * Returns the effective top Z elevation of cell (cx, cy) including multi-layer tile geometry.
 * @param {Array<Array<*>>} cells
 * @param {Array<Array<number>>} heights
 * @param {Record<string, any>} tiles
 * @param {Record<string, any>} geometry
 * @param {number} cx
 * @param {number} cy
 * @returns {number}
 */
export function getEffectiveCellTopZ(cells, heights, tiles, geometry, cx, cy) {
  if (cy < 0 || cy >= cells.length || cx < 0 || cx >= (cells[cy]?.length || 0)) return -2.0;
  const { tileType, inlineHeight } = extractCellTile(cells[cy]?.[cx]);
  if (!tileType || tileType === 'EMPTY') return -2.0;
  const rawH = heights?.[cy]?.[cx];
  const h = typeof rawH === 'number' && !Number.isNaN(rawH) ? rawH : (inlineHeight ?? 0);
  const tData = tiles?.[tileType];
  if (!Array.isArray(tData) || tData.length === 0) return h;

  const baseLayerZ = Number(tData[2]) || 0;
  const deltaZ = h !== 0 ? h - baseLayerZ : 0;
  let maxTop = -Infinity;
  for (let i = 0; i < tData.length; i += 3) {
    const layerZ = (Number(tData[i + 2]) || 0) + deltaZ;
    const geomMaxZ = getGeometryMaxZ(geometry, tData[i]);
    const layerTop = layerZ + geomMaxZ;
    if (layerTop > maxTop) maxTop = layerTop;
  }
  return Number.isFinite(maxTop) ? maxTop : h;
}

function lookupTilesetTexKey(texMap, key) {
  if (!texMap || !key) return null;
  if (Object.prototype.hasOwnProperty.call(texMap, key)) return key;
  const lower = String(key).toLowerCase();
  for (const k of Object.keys(texMap)) {
    if (k.toLowerCase() === lower) return k;
  }
  return null;
}

function resolveLowerSideUV(tileset, atlasSize, tileType, fallbackTexName) {
  const lowerMap = tileset?.lowerSideTextures;
  if (!lowerMap || typeof lowerMap !== 'object') return null;
  const candidate = lowerMap[fallbackTexName] || lowerMap[tileType] || lowerMap.DEFAULT || null;
  if (!candidate) return null;
  const matchedKey = lookupTilesetTexKey(tileset?.textures || {}, candidate);
  if (!matchedKey) return null;
  return textureCellUV(tileset, matchedKey, { imageSize: atlasSize, inset: true });
}

function resolveSideUV(tileset, atlasSize, tileType, fallbackTexName) {
  const texMap = tileset?.textures || {};
  const sideKey =
    tileset?.tileMetadata?.[tileType]?.sideTexture ||
    tileset?.tileMetadata?.[fallbackTexName]?.sideTexture ||
    tileset?.sideTextures?.[fallbackTexName] ||
    tileset?.sideTextures?.[tileType];
  const firstTex = Object.keys(texMap)[0] || null;
  const candidates = [sideKey, 'cliff', 'wall', 'wall_l', fallbackTexName, firstTex].filter(
    Boolean
  );
  for (const candidate of candidates) {
    const matchedKey = lookupTilesetTexKey(texMap, candidate);
    if (!matchedKey) continue;
    const uv = textureCellUV(tileset, matchedKey, { imageSize: atlasSize, inset: true });
    if (uv) return uv;
  }
  return null;
}

function subtractCoveredIntervals(zBottom, zTop, ranges) {
  if (zTop <= zBottom + 0.001) return [];
  if (!ranges || ranges.length === 0) return [[zBottom, zTop]];
  const sorted = ranges
    .map(([a, b]) => [Math.min(a, b), Math.max(a, b)])
    .filter(([a, b]) => b > zBottom + 0.001 && a < zTop - 0.001)
    .sort((r1, r2) => r1[0] - r2[0]);
  const out = [];
  let cursor = zBottom;
  for (const [a, b] of sorted) {
    if (a > cursor + 0.001) out.push([cursor, Math.min(a, zTop)]);
    if (b > cursor) cursor = b;
    if (cursor >= zTop - 0.001) break;
  }
  if (cursor < zTop - 0.001) out.push([cursor, zTop]);
  return out;
}

function emitSkirtSide(state, x, y, zTop, zBottom, side, uv, coveredRanges = null) {
  if (!uv) return;
  const segments = subtractCoveredIntervals(zBottom, zTop, coveredRanges);
  if (segments.length === 0) return;

  const scratch = state.scratch;
  const normal =
    side === 'S' ? [0, -1, 0] : side === 'N' ? [0, 1, 0] : side === 'W' ? [-1, 0, 0] : [1, 0, 0];
  const { u0, v0, u1, v1 } = uv;

  for (const [segBot, segTop] of segments) {
    const dz = segTop - segBot;
    if (dz <= 0.001) continue;
    const span = Math.max(1, Math.ceil(dz));
    const stepZ = dz / span;
    ensureScratchCapacity(state, scratch.vertexCount + span * 6);

    for (let s = 0; s < span; s++) {
      const zb = segBot + s * stepZ;
      const zt = zb + stepZ;
      const sliceV1 = v0 + (v1 - v0) * Math.min(1, stepZ);
      let p0, p1, p2, p3;
      if (side === 'S') {
        p0 = [x, y, zb];
        p1 = [x + 1, y, zb];
        p2 = [x + 1, y, zt];
        p3 = [x, y, zt];
      } else if (side === 'N') {
        p0 = [x + 1, y + 1, zb];
        p1 = [x, y + 1, zb];
        p2 = [x, y + 1, zt];
        p3 = [x + 1, y + 1, zt];
      } else if (side === 'W') {
        p0 = [x, y + 1, zb];
        p1 = [x, y, zb];
        p2 = [x, y, zt];
        p3 = [x, y + 1, zt];
      } else {
        p0 = [x + 1, y, zb];
        p1 = [x + 1, y + 1, zb];
        p2 = [x + 1, y + 1, zt];
        p3 = [x + 1, y, zt];
      }
      const aoBottom = s === 0 ? 0.56 : 0.74;
      const aoTop = s === span - 1 ? 0.96 : 0.84;
      const quadAO = [aoBottom, aoBottom, aoTop, aoBottom, aoTop, aoTop];
      const quadVerts = [p0, p1, p2, p0, p2, p3];
      const quadUvs = [
        [u0, sliceV1],
        [u1, sliceV1],
        [u1, v0],
        [u0, sliceV1],
        [u1, v0],
        [u0, v0],
      ];
      for (let k = 0; k < 6; k++) {
        const vi = scratch.vertexCount++;
        scratch.positions[vi * 3] = quadVerts[k][0];
        scratch.positions[vi * 3 + 1] = quadVerts[k][1];
        scratch.positions[vi * 3 + 2] = quadVerts[k][2];
        scratch.normals[vi * 3] = normal[0];
        scratch.normals[vi * 3 + 1] = normal[1];
        scratch.normals[vi * 3 + 2] = normal[2];
        scratch.uvs[vi * 2] = quadUvs[k][0];
        scratch.uvs[vi * 2 + 1] = quadUvs[k][1];
        scratch.ao[vi] = quadAO[k];
        scratch.emissive[vi] = 0.0;
      }
    }
  }
}

/**
 * Emits a tile's geometry layers and automatic cliff-skirt walls into `state.scratch`.
 * @param {Object} state
 * @param {Object} scene
 * @param {number} x
 * @param {number} y
 * @param {string} tileType
 * @param {number} cellHeight
 */
export function emitTile(state, scene, x, y, tileType, cellHeight) {
  const { cells, heights, tiles, geometry, tileset } = scene;
  const tileData = tiles?.[tileType];
  if (!tileData || !Array.isArray(tileData)) return;
  const scratch = state.scratch;
  let lastTexName = null;
  const baseLayerZ = Number(tileData[2]) || 0;
  const deltaZ = cellHeight !== 0 ? cellHeight - baseLayerZ : 0;
  const coveredWalls = { S: [], N: [], W: [], E: [] };
  const zTop = getEffectiveCellTopZ(cells, heights, tiles, geometry, x, y);
  const aoCorners = computeViewportTopVertexAO(cells, heights, tiles, geometry, x, y, zTop);

  const sheetW =
    Number(tileset?.sheetSize?.[0]) ||
    Number(state.atlasSize?.[0]) ||
    Number(tileset?.tileSize) ||
    16;
  const sheetH =
    Number(tileset?.sheetSize?.[1]) ||
    Number(state.atlasSize?.[1]) ||
    Number(tileset?.tileSize) ||
    16;
  const tilePx = Number(tileset?.tileSize) || 16;
  const padU = 0.25 / sheetW;
  const padV = 0.25 / sheetH;
  const unitU = tilePx / sheetW;
  const unitV = tilePx / sheetH;

  for (let i = 0; i < tileData.length; i += 3) {
    const geometryName = tileData[i];
    const textureName = tileData[i + 1];
    const layerZ = Number(tileData[i + 2]) || 0;
    lastTexName = textureName || lastTexName;
    const heightOffset = layerZ + deltaZ;
    const geom = geometry?.[geometryName];
    if (!geom || !Array.isArray(geom.vertices)) continue;

    ensureScratchCapacity(state, scratch.vertexCount + geom.vertices.length * 3);

    const matchedTexKey = lookupTilesetTexKey(tileset?.textures, textureName);
    const texOffset = matchedTexKey ? tileset.textures[matchedTexKey] : null;
    const emissiveVal = resolveViewportEmissive(tileset, tileType, textureName);

    for (let t = 0; t < geom.vertices.length; t++) {
      const tri = geom.vertices[t];
      const texTri = geom.surfaces?.[t] || [
        [0, 0],
        [1, 0],
        [1, 1],
      ];

      const v1 = [tri[1][0] - tri[0][0], tri[1][1] - tri[0][1], tri[1][2] - tri[0][2]];
      const v2 = [tri[2][0] - tri[0][0], tri[2][1] - tri[0][1], tri[2][2] - tri[0][2]];
      let nx = v1[1] * v2[2] - v1[2] * v2[1];
      let ny = v1[2] * v2[0] - v1[0] * v2[2];
      let nz = v1[0] * v2[1] - v1[1] * v2[0];
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      if (Math.abs(nz) > 0.5 && nz < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      } else if (Math.abs(nz) < 0.25) {
        const onS = tri.every(v => Math.abs(v[1]) < 0.01);
        const onN = tri.every(v => Math.abs(v[1] - 1) < 0.01);
        const onW = tri.every(v => Math.abs(v[0]) < 0.01);
        const onE = tri.every(v => Math.abs(v[0] - 1) < 0.01);
        if (onS && ny > 0) ny = -ny;
        if (onN && ny < 0) ny = -ny;
        if (onW && nx > 0) nx = -nx;
        if (onE && nx < 0) nx = -nx;
        const z0 = (Number(tri[0][2]) || 0) + heightOffset;
        const z1 = (Number(tri[1][2]) || 0) + heightOffset;
        const z2 = (Number(tri[2][2]) || 0) + heightOffset;
        const minZ = Math.min(z0, z1, z2);
        const maxZ = Math.max(z0, z1, z2);
        if (maxZ > minZ + 0.01) {
          if (onS) coveredWalls.S.push([minZ, maxZ]);
          if (onN) coveredWalls.N.push([minZ, maxZ]);
          if (onW) coveredWalls.W.push([minZ, maxZ]);
          if (onE) coveredWalls.E.push([minZ, maxZ]);
        }
      }

      for (let j = 0; j < 3; j++) {
        const vi = scratch.vertexCount++;
        const lx = tri[j][0];
        const ly = tri[j][1];
        scratch.positions[vi * 3] = lx + x;
        scratch.positions[vi * 3 + 1] = ly + y;
        scratch.positions[vi * 3 + 2] = tri[j][2] + heightOffset;
        scratch.normals[vi * 3] = nx;
        scratch.normals[vi * 3 + 1] = ny;
        scratch.normals[vi * 3 + 2] = nz;
        scratch.ao[vi] =
          nz > 0.5
            ? lx > 0.5
              ? ly > 0.5
                ? aoCorners.ne
                : aoCorners.se
              : ly > 0.5
                ? aoCorners.nw
                : aoCorners.sw
            : 1.0;
        scratch.emissive[vi] = emissiveVal;

        if (Array.isArray(texOffset)) {
          const [su, sv] = texTri[j];
          const rawU = (Number(texOffset[0]) + su) * unitU;
          const rawV = (Number(texOffset[1]) + sv) * unitV;
          scratch.uvs[vi * 2] = su <= 0.5 ? rawU + padU : rawU - padU;
          scratch.uvs[vi * 2 + 1] = sv <= 0.5 ? rawV + padV : rawV - padV;
        } else {
          scratch.uvs[vi * 2] = texTri[j][0];
          scratch.uvs[vi * 2 + 1] = texTri[j][1];
        }
      }
    }
  }
  const sideUV = resolveSideUV(tileset, state.atlasSize, tileType, lastTexName);
  const lowerSideUV = resolveLowerSideUV(tileset, state.atlasSize, tileType, lastTexName);
  const zS = getEffectiveCellTopZ(cells, heights, tiles, geometry, x, y - 1);
  const zN = getEffectiveCellTopZ(cells, heights, tiles, geometry, x, y + 1);
  const zW = getEffectiveCellTopZ(cells, heights, tiles, geometry, x - 1, y);
  const zE = getEffectiveCellTopZ(cells, heights, tiles, geometry, x + 1, y);
  const emitSide = (zBottom, side, covered) => {
    if (zTop <= zBottom + 0.001) return;
    const splitZ = 0.1;
    if (lowerSideUV && zBottom < splitZ - 0.001) {
      if (zTop > splitZ + 0.001) {
        emitSkirtSide(state, x, y, zTop, splitZ, side, sideUV, covered);
        emitSkirtSide(state, x, y, splitZ, zBottom, side, lowerSideUV, covered);
      } else {
        emitSkirtSide(state, x, y, zTop, zBottom, side, lowerSideUV, covered);
      }
    } else {
      emitSkirtSide(state, x, y, zTop, zBottom, side, sideUV, covered);
    }
  };
  emitSide(zS, 'S', coveredWalls.S);
  emitSide(zN, 'N', coveredWalls.N);
  emitSide(zW, 'W', coveredWalls.W);
  emitSide(zE, 'E', coveredWalls.E);
}

function emitTexturedBox(state, x0, y0, z0, x1, y1, z1, uv) {
  const scratch = state.scratch;
  ensureScratchCapacity(state, scratch.vertexCount + 36);
  const u0 = uv?.u0 ?? 0;
  const v0 = uv?.v0 ?? 0;
  const u1 = uv?.u1 ?? 1;
  const v1 = uv?.v1 ?? 1;

  const faces = [
    {
      n: [0, 0, 1],
      v: [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
    },
    {
      n: [0, 0, -1],
      v: [
        [x0, y1, z0],
        [x1, y1, z0],
        [x1, y0, z0],
        [x0, y0, z0],
      ],
    },
    {
      n: [0, -1, 0],
      v: [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x0, y0, z1],
      ],
    },
    {
      n: [0, 1, 0],
      v: [
        [x1, y1, z0],
        [x0, y1, z0],
        [x0, y1, z1],
        [x1, y1, z1],
      ],
    },
    {
      n: [-1, 0, 0],
      v: [
        [x0, y1, z0],
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z1],
      ],
    },
    {
      n: [1, 0, 0],
      v: [
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x1, y0, z1],
      ],
    },
  ];

  const quadUvs = [
    [u0, v1],
    [u1, v1],
    [u1, v0],
    [u0, v1],
    [u1, v0],
    [u0, v0],
  ];

  for (const face of faces) {
    const [a, b, c, d] = face.v;
    const verts = [a, b, c, a, c, d];
    const faceAO = face.n[2] > 0.5 ? 0.95 : 0.82;
    for (let k = 0; k < 6; k++) {
      const vi = scratch.vertexCount++;
      scratch.positions[vi * 3] = verts[k][0];
      scratch.positions[vi * 3 + 1] = verts[k][1];
      scratch.positions[vi * 3 + 2] = verts[k][2];
      scratch.normals[vi * 3] = face.n[0];
      scratch.normals[vi * 3 + 1] = face.n[1];
      scratch.normals[vi * 3 + 2] = face.n[2];
      scratch.uvs[vi * 2] = quadUvs[k][0];
      scratch.uvs[vi * 2 + 1] = quadUvs[k][1];
      scratch.ao[vi] = faceAO;
      scratch.emissive[vi] = 0.0;
    }
  }
}

function resolveStructureUV(tileset, atlasSize, tiles, preferredTile, fallbackTile) {
  const texMap = tileset?.textures || {};
  const candidates = [];
  if (preferredTile) {
    const tDef = tiles?.[preferredTile];
    if (Array.isArray(tDef) && tDef[1]) candidates.push(tDef[1]);
    candidates.push(preferredTile);
  }
  if (fallbackTile) {
    const tDef = tiles?.[fallbackTile];
    if (Array.isArray(tDef) && tDef[1]) candidates.push(tDef[1]);
    candidates.push(fallbackTile);
  }
  const firstKey = Object.keys(texMap)[0];
  if (firstKey) candidates.push(firstKey);

  for (const candidate of candidates) {
    const matchedKey = lookupTilesetTexKey(texMap, candidate);
    if (!matchedKey) continue;
    const uv = textureCellUV(tileset, matchedKey, { imageSize: atlasSize, inset: true });
    if (uv) return uv;
  }
  return { u0: 0, v0: 0, u1: 1, v1: 1 };
}

/**
 * Emit 3D multi-level structures (overpasses, bridges, stairs, ladders) from cell
 * attributes directly into the static terrain scratch buffer.
 * @param {Object} state
 * @param {Object} scene
 * @param {number} x
 * @param {number} y
 * @param {number} groundZ
 * @param {Record<string, any>} attr
 * @param {string|null} [cellTileType=null]
 * @returns {number}
 */
export function emitMultiLevelStructure(state, scene, x, y, groundZ, attr, cellTileType = null) {
  const type = attr?.elevationType;
  if (!type || type === 'ground' || attr?.invisible) return 0;

  const { tiles, tileset } = scene;
  const startVerts = state.scratch.vertexCount;
  const uv = resolveStructureUV(tileset, state.atlasSize, tiles, attr.upperTile, cellTileType);
  const sideUv =
    resolveSideUV(tileset, state.atlasSize, attr.upperTile || cellTileType, null) || uv;

  if (type === 'overpass' || type === 'bridge') {
    const upperZ = Number.isFinite(Number(attr.upperZ)) ? Number(attr.upperZ) : groundZ + 2;
    const slabThickness = 0.22;
    const deckBottom = Math.max(groundZ + 0.05, upperZ - slabThickness);
    emitTexturedBox(state, x, y, deckBottom, x + 1, y + 1, upperZ, uv);
    if (type === 'bridge') {
      emitTexturedBox(state, x, y, upperZ, x + 1, y + 0.08, upperZ + 0.14, sideUv);
      emitTexturedBox(state, x, y + 0.92, upperZ, x + 1, y + 1, upperZ + 0.14, sideUv);
    }
    if (attr.underpassWalkable === false && deckBottom > groundZ + 0.15) {
      const p = 0.14;
      emitTexturedBox(state, x, y, groundZ, x + p, y + p, deckBottom, sideUv);
      emitTexturedBox(state, x + 1 - p, y, groundZ, x + 1, y + p, deckBottom, sideUv);
      emitTexturedBox(state, x, y + 1 - p, groundZ, x + p, y + 1, deckBottom, sideUv);
      emitTexturedBox(state, x + 1 - p, y + 1 - p, groundZ, x + 1, y + 1, deckBottom, sideUv);
    }
  } else if (type === 'stairs') {
    const upperZ = Number.isFinite(Number(attr.upperZ)) ? Number(attr.upperZ) : groundZ + 1;
    const spanZ = Math.max(0.25, upperZ - groundZ);
    const dir = String(attr.stairsDir || 'N').toUpperCase();
    const steps = 4;
    for (let s = 0; s < steps; s++) {
      const f0 = s / steps;
      const f1 = (s + 1) / steps;
      const stepTop = groundZ + spanZ * f1;
      if (dir === 'N') {
        emitTexturedBox(state, x, y + f0, groundZ, x + 1, y + f1, stepTop, uv);
      } else if (dir === 'S') {
        emitTexturedBox(state, x, y + (1 - f1), groundZ, x + 1, y + (1 - f0), stepTop, uv);
      } else if (dir === 'E') {
        emitTexturedBox(state, x + f0, y, groundZ, x + f1, y + 1, stepTop, uv);
      } else {
        emitTexturedBox(state, x + (1 - f1), y, groundZ, x + (1 - f0), y + 1, stepTop, uv);
      }
    }
  } else if (type === 'ladder') {
    const upperZ = Number.isFinite(Number(attr.upperZ)) ? Number(attr.upperZ) : groundZ + 2;
    const topZ = Math.max(groundZ + 0.5, upperZ);
    const dir = String(attr.stairsDir || 'N').toUpperCase();
    const railW = 0.08;
    const depth = 0.08;
    const rungCount = Math.max(3, Math.round((topZ - groundZ) * 2.5));

    if (dir === 'N' || dir === 'S') {
      const y0 = dir === 'N' ? y + 1 - depth : y;
      const y1 = y0 + depth;
      emitTexturedBox(state, x + 0.16, y0, groundZ, x + 0.16 + railW, y1, topZ, sideUv);
      emitTexturedBox(state, x + 0.84 - railW, y0, groundZ, x + 0.84, y1, topZ, sideUv);
      for (let r = 1; r <= rungCount; r++) {
        const rz = groundZ + ((topZ - groundZ) * r) / (rungCount + 1);
        emitTexturedBox(state, x + 0.22, y0, rz - 0.03, x + 0.78, y1, rz + 0.03, uv);
      }
    } else {
      const x0 = dir === 'E' ? x + 1 - depth : x;
      const x1 = x0 + depth;
      emitTexturedBox(state, x0, y + 0.16, groundZ, x1, y + 0.16 + railW, topZ, sideUv);
      emitTexturedBox(state, x0, y + 0.84 - railW, groundZ, x1, y + 0.84, topZ, sideUv);
      for (let r = 1; r <= rungCount; r++) {
        const rz = groundZ + ((topZ - groundZ) * r) / (rungCount + 1);
        emitTexturedBox(state, x0, y + 0.22, rz - 0.03, x1, y + 0.78, rz + 0.03, uv);
      }
    }
  }

  return state.scratch.vertexCount - startVerts;
}

/**
 * Build static terrain + cliff skirts + multi-level structures into `state.scratch`.
 * @param {Object} state
 * @param {Object} scene
 * @returns {{ vertexCount: number, missingCells: Array<[number, number, number]> }}
 */
export function buildStaticTerrainMesh(state, scene) {
  const { cells = [], heights = [], attributes = [], tiles, geometry } = scene;
  const scratch = state.scratch;
  const maxVerts = Math.max(36, cells.length * (cells[0]?.length || 0) * 3 * 4);
  if (scratch.positions.length < maxVerts * 3 || !scratch.ao || !scratch.emissive) {
    scratch.positions = new Float32Array(maxVerts * 3);
    scratch.normals = new Float32Array(maxVerts * 3);
    scratch.uvs = new Float32Array(maxVerts * 2);
    scratch.ao = new Float32Array(maxVerts);
    scratch.ao.fill(1.0);
    scratch.emissive = new Float32Array(maxVerts);
  }
  scratch.vertexCount = 0;

  const missingCells = [];
  for (let y = 0; y < cells.length; y++) {
    for (let x = 0; x < cells[y].length; x++) {
      const { tileType, inlineHeight } = extractCellTile(cells[y][x]);
      const rawH = heights?.[y]?.[x];
      const cellH = typeof rawH === 'number' && !Number.isNaN(rawH) ? rawH : (inlineHeight ?? 0);
      if (tileType && tileType !== 'EMPTY') {
        if (!tiles?.[tileType]) {
          missingCells.push([x, y, cellH]);
        } else {
          emitTile(state, scene, x, y, tileType, cellH);
        }
      }
      const cellAttr = attributes?.[y]?.[x];
      if (cellAttr?.elevationType && cellAttr.elevationType !== 'ground') {
        const groundTop =
          tileType && tileType !== 'EMPTY'
            ? Math.max(cellH, getEffectiveCellTopZ(cells, heights, tiles, geometry, x, y))
            : cellH;
        emitMultiLevelStructure(state, scene, x, y, groundTop, cellAttr, tileType);
      }
    }
  }

  return { vertexCount: scratch.vertexCount, missingCells };
}

/**
 * Ray-AABB slab intersection returning the nearest non-negative hit distance `t`, or `Infinity`.
 * @param {number} ox
 * @param {number} oy
 * @param {number} oz
 * @param {number} invDx
 * @param {number} invDy
 * @param {number} invDz
 * @param {number} minX
 * @param {number} minY
 * @param {number} minZ
 * @param {number} maxX
 * @param {number} maxY
 * @param {number} maxZ
 * @returns {number}
 */
function rayAabbHit(ox, oy, oz, invDx, invDy, invDz, minX, minY, minZ, maxX, maxY, maxZ) {
  const tx1 = (minX - ox) * invDx;
  const tx2 = (maxX - ox) * invDx;
  let tmin = Math.min(tx1, tx2);
  let tmax = Math.max(tx1, tx2);

  const ty1 = (minY - oy) * invDy;
  const ty2 = (maxY - oy) * invDy;
  tmin = Math.max(tmin, Math.min(ty1, ty2));
  tmax = Math.min(tmax, Math.max(ty1, ty2));

  const tz1 = (minZ - oz) * invDz;
  const tz2 = (maxZ - oz) * invDz;
  tmin = Math.max(tmin, Math.min(tz1, tz2));
  tmax = Math.min(tmax, Math.max(tz1, tz2));

  if (tmax >= Math.max(0, tmin) && tmax > 0) {
    return tmin > 0 ? tmin : tmax;
  }
  return Infinity;
}

/**
 * Computes and caches local-space min/max bounds for a 3D preview mesh.
 * @param {Record<string, any>} mesh
 * @returns {{ minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number }|null}
 */
function getMeshLocalBounds(mesh) {
  if (!mesh?.positions || !mesh.vertexCount) return null;
  if (mesh._cachedBounds) return mesh._cachedBounds;
  const pos = mesh.positions;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < mesh.vertexCount; i++) {
    const px = pos[i * 3];
    const py = pos[i * 3 + 1];
    const pz = pos[i * 3 + 2];
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  if (!Number.isFinite(minX)) return null;
  mesh._cachedBounds = { minX, maxX, minY, maxY, minZ, maxZ };
  return mesh._cachedBounds;
}

/**
 * Resolves the world-space Z elevation of an entity (explicit `pos[2]` or cell top Z).
 * @param {Record<string, any>} entity
 * @param {Object} scene
 * @returns {number}
 */
function resolveEntityBaseZ(entity, scene) {
  const rawZ = Array.isArray(entity?.pos) ? entity.pos[2] : undefined;
  if (typeof rawZ === 'number' && Number.isFinite(rawZ)) return rawZ;
  const x = Array.isArray(entity?.pos) ? Number(entity.pos[0]) || 0 : 0;
  const y = Array.isArray(entity?.pos) ? Number(entity.pos[1]) || 0 : 0;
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
 * Full 3D ray-cast picker across terrain tiles, 3D model objects, sprites/portals,
 * and lights. Works accurately from every 3D orbit angle (pitch/yaw) and 2D ortho
 * without perspective distortion.
 * @param {number} screenX
 * @param {number} screenY
 * @param {Record<string, any>} camera
 * @param {HTMLCanvasElement} canvas
 * @param {Object} scene
 * @returns {{ cell: { x: number, y: number }|null, entity: { kind: string, index: number, id?: string, x: number, y: number }|null, hitT: number }}
 */
export function pickViewportTarget(screenX, screenY, camera, canvas, scene) {
  const empty = { cell: null, entity: null, hitT: Infinity };
  const {
    cells,
    heights,
    tiles,
    geometry,
    viewMode,
    sprites = [],
    objects = [],
    lights = [],
    modelMeshCache = null,
    spritePreviewCache = null,
  } = scene || {};
  if (!cells || cells.length === 0 || !canvas) return empty;

  const rect = canvas.getBoundingClientRect
    ? canvas.getBoundingClientRect()
    : { width: canvas.width, height: canvas.height };
  const cssWidth = rect.width || canvas.width;
  const cssHeight = rect.height || canvas.height;
  if (!cssWidth || !cssHeight) return empty;

  const normX = (screenX / cssWidth) * 2 - 1;
  const normY = 1 - (screenY / cssHeight) * 2;
  const aspect = cssWidth / cssHeight;

  let viewMatrixForBillboard = null;
  let camX, camY, camZ, rayDirX, rayDirY, rayDirZ;
  if (viewMode === '2D') {
    const halfH = camera.distance * 0.5;
    camX = camera.centerX + normX * halfH * aspect;
    camY = camera.centerY - normY * halfH;
    camZ = 200;
    rayDirX = 0;
    rayDirY = 0;
    rayDirZ = -1;
  } else {
    const { projectionMatrix, viewMatrix } = buildViewportCameraMatrices(
      camera,
      viewMode,
      cssWidth,
      cssHeight
    );
    viewMatrixForBillboard = viewMatrix;
    const invVP = invert(mul(projectionMatrix, viewMatrix));
    if (!invVP) return empty;

    const unproject = ndcZ => {
      const ux = normX * invVP[0] + normY * invVP[4] + ndcZ * invVP[8] + invVP[12];
      const uy = normX * invVP[1] + normY * invVP[5] + ndcZ * invVP[9] + invVP[13];
      const uz = normX * invVP[2] + normY * invVP[6] + ndcZ * invVP[10] + invVP[14];
      const uw = normX * invVP[3] + normY * invVP[7] + ndcZ * invVP[11] + invVP[15];
      return Math.abs(uw) > 1e-6 ? [ux / uw, uy / uw, uz / uw] : [ux, uy, uz];
    };

    const nearPt = unproject(-1);
    const farPt = unproject(1);
    camX = nearPt[0];
    camY = nearPt[1];
    camZ = nearPt[2];
    const dx = farPt[0] - nearPt[0];
    const dy = farPt[1] - nearPt[1];
    const dz = farPt[2] - nearPt[2];
    const dLen = Math.hypot(dx, dy, dz);
    if (dLen < 1e-6) return empty;
    rayDirX = dx / dLen;
    rayDirY = dy / dLen;
    rayDirZ = dz / dLen;
  }

  const invDx = Math.abs(rayDirX) > 1e-6 ? 1 / rayDirX : Infinity;
  const invDy = Math.abs(rayDirY) > 1e-6 ? 1 / rayDirY : Infinity;
  const invDz = Math.abs(rayDirZ) > 1e-6 ? 1 / rayDirZ : Infinity;

  let bestEntity = null;
  let bestEntityT = Infinity;

  for (let i = 0; i < objects.length; i++) {
    const obj = objects[i];
    if (!obj) continue;
    const ox = (Array.isArray(obj.pos) ? Number(obj.pos[0]) || 0 : 0) + 0.5;
    const oy = (Array.isArray(obj.pos) ? Number(obj.pos[1]) || 0 : 0) + 0.5;
    const oz = resolveEntityBaseZ(obj, scene);
    const mesh = modelMeshCache?.get?.(obj.type);
    const bounds = getMeshLocalBounds(mesh);
    const isYUp = mesh?.modelSpace === 'y-up';
    let localMinX = -0.35;
    let localMaxX = 0.35;
    let localMinY = -0.35;
    let localMaxY = 0.35;
    let localMinZ = 0;
    let localMaxZ = 0.95;
    if (bounds) {
      const norm = Number.isFinite(mesh.normScale) && mesh.normScale > 0 ? mesh.normScale : 1;
      const scaleArr = Array.isArray(obj.scale)
        ? obj.scale
        : typeof obj.scale === 'number'
          ? [obj.scale, obj.scale, obj.scale]
          : [1, 1, 1];
      const sx = norm * (Number(scaleArr[0]) || 1);
      const sy = norm * (Number(scaleArr[1]) || 1);
      const sz = norm * (Number(scaleArr[2]) || 1);
      // Match buildModelWorldTransform(): Y-up models rotate +90 deg around X -> (x, y, z) -> (x, -z, y)
      const rawMinX = bounds.minX * sx;
      const rawMaxX = bounds.maxX * sx;
      const rawMinY = isYUp ? -bounds.maxZ * sz : bounds.minY * sy;
      const rawMaxY = isYUp ? -bounds.minZ * sz : bounds.maxY * sy;
      const rawMinZ = isYUp ? bounds.minY * sy : bounds.minZ * sz;
      const rawMaxZ = isYUp ? bounds.maxY * sy : bounds.maxZ * sz;
      const padX = Math.max(0, 0.32 - (rawMaxX - rawMinX) * 0.5);
      const padY = Math.max(0, 0.32 - (rawMaxY - rawMinY) * 0.5);
      localMinX = rawMinX - padX;
      localMaxX = rawMaxX + padX;
      localMinY = rawMinY - padY;
      localMaxY = rawMaxY + padY;
      localMinZ = rawMinZ;
      localMaxZ = Math.max(rawMinZ + 0.4, rawMaxZ);
    }
    const rotDeg = Array.isArray(obj.rotation) ? obj.rotation : [0, 0, 0];
    const rxDeg = Number(rotDeg[0]) || 0;
    const ryDeg = Number(rotDeg[1]) || 0;
    const rzDeg = Number(rotDeg[2]) || 0;
    const hasExplicitRot = Math.abs(rxDeg) > 1e-4 || Math.abs(ryDeg) > 1e-4 || Math.abs(rzDeg) > 1e-4;
    let yawDeg = isYUp ? ryDeg : rzDeg;
    if (!hasExplicitRot) {
      yawDeg =
        obj.facing === 'Up' ? 180 : obj.facing === 'Left' ? -90 : obj.facing === 'Right' ? 90 : 0;
    } else if (!isYUp && typeof obj.rotation === 'number') {
      yawDeg = obj.rotation;
    }
    const yawRad = (yawDeg * Math.PI) / 180;
    let t;
    if (Math.abs(yawRad) > 1e-5) {
      const cosR = Math.cos(-yawRad);
      const sinR = Math.sin(-yawRad);
      const rx0 = camX - ox;
      const ry0 = camY - oy;
      const loX = rx0 * cosR - ry0 * sinR;
      const loY = rx0 * sinR + ry0 * cosR;
      const ldX = rayDirX * cosR - rayDirY * sinR;
      const ldY = rayDirX * sinR + rayDirY * cosR;
      const lInvDx = Math.abs(ldX) > 1e-6 ? 1 / ldX : Infinity;
      const lInvDy = Math.abs(ldY) > 1e-6 ? 1 / ldY : Infinity;
      t = rayAabbHit(
        loX,
        loY,
        camZ - oz,
        lInvDx,
        lInvDy,
        invDz,
        localMinX,
        localMinY,
        localMinZ,
        localMaxX,
        localMaxY,
        localMaxZ
      );
    } else {
      t = rayAabbHit(
        camX,
        camY,
        camZ,
        invDx,
        invDy,
        invDz,
        ox + localMinX,
        oy + localMinY,
        oz + localMinZ,
        ox + localMaxX,
        oy + localMaxY,
        oz + localMaxZ
      );
    }
    if (t < bestEntityT) {
      bestEntityT = t;
      bestEntity = {
        kind: 'object',
        index: i,
        id: obj.id || obj.type,
        x: Math.floor(ox),
        y: Math.floor(oy),
      };
    }
  }

  for (let i = 0; i < sprites.length; i++) {
    const sp = sprites[i];
    if (!sp) continue;
    const sxPos = (Array.isArray(sp.pos) ? Number(sp.pos[0]) || 0 : 0) + 0.5;
    const syPos = (Array.isArray(sp.pos) ? Number(sp.pos[1]) || 0 : 0) + 0.5;
    const szPos = resolveEntityBaseZ(sp, scene);
    const preview = spritePreviewCache?.get?.(sp.type);
    const defScale = Array.isArray(preview?.scale) ? preview.scale : [1, 1, 1];
    const entScale = Array.isArray(sp.scale)
      ? sp.scale
      : typeof sp.scale === 'number'
        ? [sp.scale, sp.scale, sp.scale]
        : [1, 1, 1];
    const scaleX = (Number(defScale[0]) || 1) * (Number(entScale[0]) || 1);
    const scaleZ =
      (Number(defScale[2]) || Number(defScale[1]) || 1) *
      (Number(entScale[2]) || Number(entScale[1]) || 1);
    const aspectSp = Number.isFinite(preview?.aspectRatio) ? preview.aspectRatio : 1.0;
    const worldSize = Array.isArray(preview?.worldSize) ? preview.worldSize : null;
    const baseH =
      worldSize && Number.isFinite(Number(worldSize[1])) && Number(worldSize[1]) > 0
        ? Number(worldSize[1])
        : 1.15;
    const quadH = Math.max(0.4, Math.min(4.5, baseH * scaleZ));
    const halfW =
      worldSize && Number.isFinite(Number(worldSize[0])) && Number(worldSize[0]) > 0
        ? Math.max(0.35, Math.min(4.5, Number(worldSize[0]) * scaleX)) / 2
        : (quadH * aspectSp * Math.max(0.35, Math.min(4.0, scaleX))) / 2;

    let t = Infinity;
    if (viewMode !== '2D' && viewMatrixForBillboard) {
      let rx = Number(viewMatrixForBillboard[0]) || 1;
      let ry = Number(viewMatrixForBillboard[4]) || 0;
      const rLen = Math.hypot(rx, ry);
      if (rLen > 1e-4) {
        rx /= rLen;
        ry /= rLen;
        const nx = ry;
        const ny = -rx;
        const denom = rayDirX * nx + rayDirY * ny;
        if (Math.abs(denom) > 1e-6) {
          const hitT = ((sxPos - camX) * nx + (syPos - camY) * ny) / denom;
          if (hitT >= 0) {
            const hx = camX + rayDirX * hitT - sxPos;
            const hy = camY + rayDirY * hitT - syPos;
            const hz = camZ + rayDirZ * hitT - szPos;
            const localX = hx * rx + hy * ry;
            if (Math.abs(localX) <= halfW && hz >= 0 && hz <= quadH) {
              t = hitT;
            }
          }
        }
      }
    } else {
      t = rayAabbHit(
        camX,
        camY,
        camZ,
        invDx,
        invDy,
        invDz,
        sxPos - halfW,
        syPos - halfW,
        szPos,
        sxPos + halfW,
        syPos + halfW,
        szPos + quadH
      );
    }
    if (t < bestEntityT) {
      bestEntityT = t;
      const isPortal =
        (Array.isArray(sp.zones) && sp.zones.length > 0) || sp.type === 'furniture/portal';
      bestEntity = {
        kind: isPortal ? 'portal' : 'sprite',
        index: i,
        id: sp.id || sp.type,
        x: Math.floor(sxPos),
        y: Math.floor(syPos),
      };
    }
  }

  for (let i = 0; i < lights.length; i++) {
    const lt = lights[i];
    if (!lt) continue;
    const lx = (Array.isArray(lt.pos) ? Number(lt.pos[0]) || 0 : 0) + 0.5;
    const ly = (Array.isArray(lt.pos) ? Number(lt.pos[1]) || 0 : 0) + 0.5;
    const lz = resolveEntityBaseZ(lt, scene);
    const t = rayAabbHit(
      camX,
      camY,
      camZ,
      invDx,
      invDy,
      invDz,
      lx - 0.3,
      ly - 0.3,
      lz,
      lx + 0.3,
      ly + 0.3,
      lz + 0.75
    );
    if (t < bestEntityT) {
      bestEntityT = t;
      bestEntity = {
        kind: 'light',
        index: i,
        id: lt.id || `light-${i + 1}`,
        x: Math.floor(lx),
        y: Math.floor(ly),
      };
    }
  }

  const rows = cells.length;
  const cols = cells[0]?.length || 0;
  let bestTileT = Infinity;
  let bestTile = null;

  if (viewMode === '2D') {
    const cx = Math.floor(camX);
    const cy = Math.floor(camY);
    if (cx >= 0 && cx < cols && cy >= 0 && cy < rows) {
      bestTile = { x: cx, y: cy };
      bestTileT = 200;
    }
  } else {
    // Broad-phase grid AABB rejection avoids scanning all rows*cols when ray misses the map
    const gridHitT = rayAabbHit(camX, camY, camZ, invDx, invDy, invDz, 0, 0, -16, cols, rows, 64);
    if (gridHitT < Infinity) {
      for (let cy = 0; cy < rows; cy++) {
        for (let cx = 0; cx < cols; cx++) {
          const effTop = getEffectiveCellTopZ(cells, heights, tiles, geometry, cx, cy);
          const isEmpty = effTop <= -1.99;
          const zMax = isEmpty ? 0 : effTop;
          const zMin = isEmpty ? -0.05 : Math.min(-0.05, zMax - 1.5);
          const t = rayAabbHit(
            camX,
            camY,
            camZ,
            invDx,
            invDy,
            invDz,
            cx,
            cy,
            zMin,
            cx + 1,
            cy + 1,
            zMax
          );
          if (t < bestTileT) {
            bestTileT = t;
            bestTile = { x: cx, y: cy };
          }
        }
      }
    }
    if (!bestTile && Math.abs(rayDirZ) > 1e-6) {
      const tFloor = -camZ / rayDirZ;
      if (tFloor >= 0) {
        const fx = Math.floor(camX + tFloor * rayDirX);
        const fy = Math.floor(camY + tFloor * rayDirY);
        if (fx >= 0 && fx < cols && fy >= 0 && fy < rows) {
          bestTile = { x: fx, y: fy };
          bestTileT = tFloor;
        }
      }
    }
  }

  const pickedEntity =
    bestEntity && (bestEntityT <= bestTileT + 0.08 || !bestTile) ? bestEntity : null;
  const cell = bestTile || (pickedEntity ? { x: pickedEntity.x, y: pickedEntity.y } : null);
  return {
    cell,
    entity: pickedEntity,
    hitT: pickedEntity ? bestEntityT : bestTileT,
  };
}

/**
 * Ray-box cell picking for both 2D orthographic and 3D perspective viewports.
 * @param {number} screenX
 * @param {number} screenY
 * @param {Record<string, any>} camera
 * @param {HTMLCanvasElement} canvas
 * @param {Object} scene
 * @returns {{ x: number, y: number }|null}
 */
export function screenToCell(screenX, screenY, camera, canvas, scene) {
  return pickViewportTarget(screenX, screenY, camera, canvas, scene).cell;
}
