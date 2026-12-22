/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * ZoneMeshBuilder - Builds 16x16 chunked WebGL meshes for a Zone,
 * including per-vertex normals, vertex AO, emissive channels, animated
 * tile UV tracking, per-tile cliff textures, and tactical overlays.
 */
export const CHUNK_SIZE = 16;

const SIDE_NORMALS = {
  S: [0, -1, 0],
  N: [0, 1, 0],
  W: [-1, 0, 0],
  E: [1, 0, 0],
};

/**
 * Computes the effective top Z elevation for a cell (i, j).
 * @param {object} zone
 * @param {number} i - Local X index [0..width-1]
 * @param {number} j - Local Y index [0..height-1]
 * @returns {number}
 */
export function getCellTopZ(zone, i, j) {
  const width = zone.size[0];
  const height = zone.size[1];
  if (i < 0 || j < 0 || i >= width || j >= height) return 0;
  const idx = j * width + i;
  const cell = zone.cells?.[idx];
  if (!cell || !Array.isArray(cell) || cell.length < 3) return 0;
  const baseZ = typeof cell[2] === 'number' ? cell[2] : 0;
  const heightOverride =
    zone.heights && zone.heights[j] && typeof zone.heights[j][i] === 'number'
      ? zone.heights[j][i]
      : null;
  return heightOverride !== null ? heightOverride : baseZ;
}

/**
 * Computes flat triangle normals for an array of triangle coordinates.
 * @param {number[]} verts - Flat array of [x,y,z,...] (multiple of 9)
 * @returns {number[]} Flat array of normals matching verts length
 * @param {*} [tileOrigin] - Tile origin.
 */
export function computeTriangleNormals(verts, tileOrigin = null) {
  const norms = new Array(verts.length);
  const ox = Array.isArray(tileOrigin) ? tileOrigin[0] : null;
  const oy = Array.isArray(tileOrigin) ? tileOrigin[1] : null;
  for (let i = 0; i + 8 < verts.length; i += 9) {
    const x0 = verts[i];
    const y0 = verts[i + 1];
    const z0 = verts[i + 2];
    const x1 = verts[i + 3];
    const y1 = verts[i + 4];
    const z1 = verts[i + 5];
    const x2 = verts[i + 6];
    const y2 = verts[i + 7];
    const z2 = verts[i + 8];
    const ux = x1 - x0;
    const uy = y1 - y0;
    const uz = z1 - z0;
    const vx = x2 - x0;
    const vy = y2 - y0;
    const vz = z2 - z0;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-6) {
      nx /= len;
      ny /= len;
      nz /= len;
    } else {
      nx = 0;
      ny = 0;
      nz = 1;
    }
    // Ensure CW-wound horizontal/sloped floor tiles (e.g. FLAT) always face upward (+Z)
    if (nz < -0.5) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    } else if (Math.abs(nz) < 0.05 && ox !== null && oy !== null) {
      // Ensure legacy vertical wall tiles on outer cell boundaries (WALL_T/B/L/R) face outward
      const cx = (x0 + x1 + x2) / 3 - ox;
      const cy = (y0 + y1 + y2) / 3 - oy;
      const onOuterX = Math.abs(nx) > 0.9 && (cx <= 0.02 || cx >= 0.98);
      const onOuterY = Math.abs(ny) > 0.9 && (cy <= 0.02 || cy >= 0.98);
      if (onOuterX || onOuterY) {
        const outX = cx - 0.5;
        const outY = cy - 0.5;
        if (nx * outX + ny * outY < 0) {
          nx = -nx;
          ny = -ny;
        }
      }
    }
    for (let k = 0; k < 3; k++) {
      norms[i + k * 3] = nx;
      norms[i + k * 3 + 1] = ny;
      norms[i + k * 3 + 2] = nz;
    }
  }
  return norms;
}

/**
 * Computes per-vertex top-surface ambient occlusion based on taller neighbors.
 * @param {Zone} zone - Zone.
 * @param {number} i - I.
 * @param {number} j - J.
 * @param {*} zTop - Z top.
 * @returns {{ sw: any, se: any, nw: any, ne: any }}
 */
function computeTopVertexAO(zone, i, j, zTop) {
  const width = zone.size[0];
  const height = zone.size[1];
  const sampleHigher = (ni, nj) => {
    if (ni < 0 || nj < 0 || ni >= width || nj >= height) return 0;
    return getCellTopZ(zone, ni, nj) > zTop + 0.15 ? 1 : 0;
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
 * Emits vertical cliff skirt quads between (x, y, zTop) and lower neighbor zBottom.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} zTop - Z top.
 * @param {number} zBottom - Z bottom.
 * @param {*} side - Side.
 * @param {*} uvRect - UV rect.
 * @param {*} emissive - Emissive.
 * @param {*} outVerts - Out verts.
 * @param {*} outTex - Out tex.
 * @param {*} outNorms - Out norms.
 * @param {*} outAO - Out ao.
 * @param {*} outEmissive - Out emissive.
 */
function emitCliffQuad(
  x,
  y,
  zTop,
  zBottom,
  side,
  uvRect,
  emissive,
  outVerts,
  outTex,
  outNorms,
  outAO,
  outEmissive
) {
  if (zTop <= zBottom + 0.001) return;
  const [u0, v0, u1, v1] = uvRect;
  const span = Math.max(1, Math.ceil(zTop - zBottom));
  const stepZ = (zTop - zBottom) / span;
  const normal = SIDE_NORMALS[side] || [0, -1, 0];

  for (let s = 0; s < span; s++) {
    const zb = zBottom + s * stepZ;
    const zt = zb + stepZ;
    let p0;
    let p1;
    let p2;
    let p3;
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

    outVerts.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    outTex.push(u0, v1, u1, v1, u1, v0, u0, v1, u1, v0, u0, v0);
    for (let v = 0; v < 6; v++) {
      outNorms.push(normal[0], normal[1], normal[2]);
      outEmissive.push(emissive);
    }
    outAO.push(aoBottom, aoBottom, aoTop, aoBottom, aoTop, aoTop);
  }
}

/**
 * Case-insensitive lookup helper inside a tileset dictionary.
 * @param {*} texMap - Tex map.
 * @param {string} key - Key.
 * @returns {*|null}
 */
function lookupTextureOffset(texMap, key) {
  if (!texMap || !key) return null;
  if (texMap[key]) return texMap[key];
  const lower = String(key).toLowerCase();
  for (const k of Object.keys(texMap)) {
    if (k.toLowerCase() === lower) return texMap[k];
  }
  return null;
}

function resolveLowerCliffUVRect(tileset, tileId, fallbackTexId) {
  const lowerMap = tileset?.lowerSideTextures;
  if (!lowerMap || typeof lowerMap !== 'object') return null;
  const key = lowerMap[fallbackTexId] || lowerMap[tileId] || lowerMap.DEFAULT || null;
  if (!key) return null;
  const texOffset = lookupTextureOffset(tileset?.textures || {}, key);
  if (!texOffset) return null;
  const sw = tileset?.sheetSize?.[0] || 256;
  const sh = tileset?.sheetSize?.[1] || 256;
  const ts = tileset?.tileSize || 16;
  const uw = ts / sw;
  const vh = ts / sh;
  const insetU = 0.25 / sw;
  const insetV = 0.25 / sh;
  const u0 = texOffset[0] * uw + insetU;
  const v0 = texOffset[1] * vh + insetV;
  return [u0, v0, u0 + uw - insetU * 2, v0 + vh - insetV * 2];
}

/**
 * Resolves a [u0, v0, u1, v1] UV rectangle for cliff walls from per-tile
 * sideTexture metadata, common cliff keys (case-insensitive), or fallback texture.
 * @param {Record<string, any>} tileset - Tileset.
 * @param {string} tileId - Tile ID.
 * @param {string} fallbackTexId - Fallback tex ID.
 * @returns {number[]}
 */
function resolveCliffUVRect(tileset, tileId, fallbackTexId) {
  const texMap = tileset?.textures || {};
  const metaSideKey =
    tileset?.tileMetadata?.[tileId]?.sideTexture ||
    tileset?.tileMetadata?.[fallbackTexId]?.sideTexture ||
    tileset?.sideTextures?.[fallbackTexId];

  const texOffset = lookupTextureOffset(texMap, metaSideKey) ||
    lookupTextureOffset(texMap, 'cliff') ||
    lookupTextureOffset(texMap, 'wall') ||
    lookupTextureOffset(texMap, 'wall_l') ||
    lookupTextureOffset(texMap, fallbackTexId) || [0, 0];

  const sw = tileset?.sheetSize?.[0] || 256;
  const sh = tileset?.sheetSize?.[1] || 256;
  const ts = tileset?.tileSize || 16;
  const uw = ts / sw;
  const vh = ts / sh;
  const insetU = 0.25 / sw;
  const insetV = 0.25 / sh;
  const u0 = texOffset[0] * uw + insetU;
  const v0 = texOffset[1] * vh + insetV;
  return [u0, v0, u0 + uw - insetU * 2, v0 + vh - insetV * 2];
}

/**
 * Resolves emissive intensity [0..1+] for a tile or texture variant.
 * @param {Record<string, any>} tileset - Tileset.
 * @param {string} tileId - Tile ID.
 * @param {string} texId - Tex ID.
 * @returns {number}
 */
function resolveEmissive(tileset, tileId, texId) {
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

/**
 * Builds 16x16 chunked vertex, normal, UV, AO & emissive buffers for a Zone.
 * @param {object} zone
 * @returns {Array<object>}
 */
export function buildZoneChunks(zone) {
  const width = zone.size[0];
  const height = zone.size[1];
  const rm = zone.engine.renderManager;
  const gl = zone.engine.gl;
  const chunksX = Math.ceil(width / CHUNK_SIZE);
  const chunksY = Math.ceil(height / CHUNK_SIZE);
  const chunks = [];
  const sw = zone.tileset?.sheetSize?.[0] || 256;
  const sh = zone.tileset?.sheetSize?.[1] || 256;
  const ts = zone.tileset?.tileSize || 16;
  const uw = ts / sw;
  const vh = ts / sh;

  for (let cy = 0; cy < chunksY; cy++) {
    for (let cx = 0; cx < chunksX; cx++) {
      const startX = cx * CHUNK_SIZE;
      const startY = cy * CHUNK_SIZE;
      const endX = Math.min(startX + CHUNK_SIZE, width);
      const endY = Math.min(startY + CHUNK_SIZE, height);

      const chunkVerts = [];
      const chunkTex = [];
      const chunkNorms = [];
      const chunkAO = [];
      const chunkEmissive = [];
      const animatedCells = [];

      for (let j = startY; j < endY; j++) {
        for (let i = startX; i < endX; i++) {
          const k = j * width + i;
          const cell = zone.cells[k];
          if (!cell || !Array.isArray(cell)) continue;

          const layers = Math.floor(cell.length / 3);
          const heightOverride =
            zone.heights && zone.heights[j] && typeof zone.heights[j][i] === 'number'
              ? zone.heights[j][i]
              : null;

          const zTop = getCellTopZ(zone, i, j);
          const aoCorners = computeTopVertexAO(zone, i, j, zTop);
          const wx = zone.bounds[0] + i;
          const wy = zone.bounds[1] + j;

          const baseZ0 = typeof cell[2] === 'number' ? cell[2] : 0;
          let lastTileId = 0;
          let lastTexId = 0;
          for (let l = 0; l < layers; l++) {
            const tileId = cell[3 * l];
            const tileVariant = cell[3 * l + 1];
            lastTileId = tileId;
            lastTexId = tileVariant;
            let z = cell[3 * l + 2];
            if (typeof z !== 'number') z = 0;
            const layerOverride = heightOverride !== null ? heightOverride + (z - baseZ0) : null;
            const tilePos = [wx, wy, z];
            const verts = zone.tileset.getTileVertices(tileId, tilePos, layerOverride);
            const tcoords = zone.tileset.getTileTexCoords(tileId, tileVariant);
            const norms = computeTriangleNormals(verts, [wx, wy]);
            const emissiveVal = resolveEmissive(zone.tileset, tileId, tileVariant);

            const animSpec =
              zone.tileset?.animations?.[tileVariant] || zone.tileset?.animations?.[tileId];
            if (animSpec && (Array.isArray(animSpec.frames) || Array.isArray(animSpec.scroll))) {
              const texStartIdx = chunkTex.length;
              const baseOffset = lookupTextureOffset(zone.tileset?.textures, tileVariant) || [0, 0];
              animatedCells.push({
                texStartIdx,
                count: tcoords.length,
                baseCoords: new Float32Array(tcoords),
                baseCol: baseOffset[0],
                baseRow: baseOffset[1],
                spec: animSpec,
                lastFrame: -1,
              });
            }

            for (let v = 0; v < verts.length; v++) chunkVerts.push(verts[v]);
            for (let t = 0; t < tcoords.length; t++) chunkTex.push(tcoords[t]);
            for (let n = 0; n < norms.length; n++) chunkNorms.push(norms[n]);

            for (let v = 0; v + 2 < verts.length; v += 3) {
              const vx = verts[v] - wx;
              const vy = verts[v + 1] - wy;
              let ao = 1.0;
              if (norms[v + 2] > 0.5) {
                ao =
                  vx > 0.5
                    ? vy > 0.5
                      ? aoCorners.ne
                      : aoCorners.se
                    : vy > 0.5
                      ? aoCorners.nw
                      : aoCorners.sw;
              }
              chunkAO.push(ao);
              chunkEmissive.push(emissiveVal);
            }
          }

          // Multi-level Overpass / Bridge / Stairs / Ladder geometry
          // Skip emitting solid geometry when `cellAttr.invisible` is true (e.g. invisible walkway over water / 3D bridge)
          const cellAttr =
            typeof zone.getCellAttribute === 'function'
              ? zone.getCellAttribute(i, j)
              : Array.isArray(zone.attributes)
                ? zone.attributes[j]?.[i]
                : zone.attributes?.cells?.[j]?.[i];
          if (
            cellAttr &&
            !cellAttr.invisible &&
            (cellAttr.elevationType === 'overpass' || cellAttr.elevationType === 'bridge') &&
            typeof cellAttr.upperZ === 'number' &&
            cellAttr.upperZ > zTop + 0.05
          ) {
            const deckZ = cellAttr.upperZ;
            const deckThick = 0.22;
            const deckUV = resolveCliffUVRect(
              zone.tileset,
              cellAttr.upperTile || lastTileId,
              cellAttr.upperTile || lastTexId
            );
            const [du0, dv0, du1, dv1] = deckUV;
            // Top surface of elevated walkway
            chunkVerts.push(
              wx,
              wy,
              deckZ,
              wx + 1,
              wy,
              deckZ,
              wx + 1,
              wy + 1,
              deckZ,
              wx,
              wy,
              deckZ,
              wx + 1,
              wy + 1,
              deckZ,
              wx,
              wy + 1,
              deckZ
            );
            chunkTex.push(du0, dv0, du1, dv0, du1, dv1, du0, dv0, du1, dv1, du0, dv1);
            for (let v = 0; v < 6; v++) {
              chunkNorms.push(0, 0, 1);
              chunkAO.push(0.95);
              chunkEmissive.push(0);
            }
            // Thin side rim for the elevated deck
            for (const side of ['S', 'N', 'W', 'E']) {
              emitCliffQuad(
                wx,
                wy,
                deckZ,
                deckZ - deckThick,
                side,
                deckUV,
                0,
                chunkVerts,
                chunkTex,
                chunkNorms,
                chunkAO,
                chunkEmissive
              );
            }
          } else if (
            cellAttr &&
            !cellAttr.invisible &&
            cellAttr.elevationType === 'stairs' &&
            typeof cellAttr.upperZ === 'number' &&
            cellAttr.upperZ > zTop + 0.05
          ) {
            const upperZ = cellAttr.upperZ;
            const dir = String(cellAttr.stairsDir || 'N').toUpperCase();
            const steps = 4;
            const stepUV = resolveCliffUVRect(
              zone.tileset,
              cellAttr.upperTile || lastTileId,
              cellAttr.upperTile || lastTexId
            );
            const [su0, sv0, su1, sv1] = stepUV;
            for (let s = 0; s < steps; s++) {
              const t0 = s / steps;
              const t1 = (s + 1) / steps;
              const szTop = zTop + (upperZ - zTop) * t1;
              let x0 = wx,
                x1 = wx + 1,
                y0 = wy,
                y1 = wy + 1;
              if (dir === 'N') {
                y0 = wy + t0;
                y1 = wy + t1;
              } else if (dir === 'S') {
                y0 = wy + (1 - t1);
                y1 = wy + (1 - t0);
              } else if (dir === 'E') {
                x0 = wx + t0;
                x1 = wx + t1;
              } else if (dir === 'W') {
                x0 = wx + (1 - t1);
                x1 = wx + (1 - t0);
              }
              // Step tread top
              chunkVerts.push(
                x0,
                y0,
                szTop,
                x1,
                y0,
                szTop,
                x1,
                y1,
                szTop,
                x0,
                y0,
                szTop,
                x1,
                y1,
                szTop,
                x0,
                y1,
                szTop
              );
              chunkTex.push(su0, sv0, su1, sv0, su1, sv1, su0, sv0, su1, sv1, su0, sv1);
              for (let v = 0; v < 6; v++) {
                chunkNorms.push(0, 0, 1);
                chunkAO.push(0.92);
                chunkEmissive.push(0);
              }
              // Step riser face
              const riserZ0 = s === 0 ? zTop : zTop + (upperZ - zTop) * t0;
              if (dir === 'N') {
                chunkVerts.push(
                  x0,
                  y0,
                  riserZ0,
                  x1,
                  y0,
                  riserZ0,
                  x1,
                  y0,
                  szTop,
                  x0,
                  y0,
                  riserZ0,
                  x1,
                  y0,
                  szTop,
                  x0,
                  y0,
                  szTop
                );
                for (let v = 0; v < 6; v++) {
                  chunkNorms.push(0, -1, 0);
                  chunkAO.push(0.75);
                  chunkEmissive.push(0);
                }
              } else if (dir === 'S') {
                chunkVerts.push(
                  x0,
                  y1,
                  riserZ0,
                  x1,
                  y1,
                  riserZ0,
                  x1,
                  y1,
                  szTop,
                  x0,
                  y1,
                  riserZ0,
                  x1,
                  y1,
                  szTop,
                  x0,
                  y1,
                  szTop
                );
                for (let v = 0; v < 6; v++) {
                  chunkNorms.push(0, 1, 0);
                  chunkAO.push(0.75);
                  chunkEmissive.push(0);
                }
              } else if (dir === 'E') {
                chunkVerts.push(
                  x0,
                  y0,
                  riserZ0,
                  x0,
                  y1,
                  riserZ0,
                  x0,
                  y1,
                  szTop,
                  x0,
                  y0,
                  riserZ0,
                  x0,
                  y1,
                  szTop,
                  x0,
                  y0,
                  szTop
                );
                for (let v = 0; v < 6; v++) {
                  chunkNorms.push(-1, 0, 0);
                  chunkAO.push(0.75);
                  chunkEmissive.push(0);
                }
              } else {
                chunkVerts.push(
                  x1,
                  y0,
                  riserZ0,
                  x1,
                  y1,
                  riserZ0,
                  x1,
                  y1,
                  szTop,
                  x1,
                  y0,
                  riserZ0,
                  x1,
                  y1,
                  szTop,
                  x1,
                  y0,
                  szTop
                );
                for (let v = 0; v < 6; v++) {
                  chunkNorms.push(1, 0, 0);
                  chunkAO.push(0.75);
                  chunkEmissive.push(0);
                }
              }
              chunkTex.push(su0, sv0, su1, sv0, su1, sv1, su0, sv0, su1, sv1, su0, sv1);
            }
          } else if (
            cellAttr &&
            !cellAttr.invisible &&
            cellAttr.elevationType === 'ladder' &&
            typeof cellAttr.upperZ === 'number' &&
            cellAttr.upperZ > zTop + 0.05
          ) {
            // 3D ladder rails and rungs (parity with Studio mapWebGLRenderer)
            const upperZ = cellAttr.upperZ;
            const dir = String(cellAttr.stairsDir || 'N').toUpperCase();
            const ladderUV = resolveCliffUVRect(
              zone.tileset,
              cellAttr.upperTile || lastTileId,
              cellAttr.upperTile || lastTexId
            );
            const [lu0, lv0, lu1, lv1] = ladderUV;
            const pushQuadVerts = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz) => {
              chunkVerts.push(
                ax,
                ay,
                az,
                bx,
                by,
                bz,
                cx,
                cy,
                cz,
                ax,
                ay,
                az,
                cx,
                cy,
                cz,
                dx,
                dy,
                dz
              );
              chunkTex.push(lu0, lv0, lu1, lv0, lu1, lv1, lu0, lv0, lu1, lv1, lu0, lv1);
              for (let v = 0; v < 6; v++) {
                chunkNorms.push(nx, ny, nz);
                chunkAO.push(0.88);
                chunkEmissive.push(0);
              }
            };
            const ladderSpan = upperZ - zTop;
            const rungCount = Math.max(2, Math.round(ladderSpan * 3));
            const railW = 0.08;
            const rungH = 0.06;
            const inset = 0.18;
            const isEW = dir === 'E' || dir === 'W';
            if (!isEW) {
              const ly = dir === 'S' ? wy + 0.06 : wy + 0.94;
              const ny = dir === 'S' ? -1 : 1;
              // Two vertical rails
              pushQuadVerts(
                wx + inset,
                ly,
                zTop,
                wx + inset + railW,
                ly,
                zTop,
                wx + inset + railW,
                ly,
                upperZ,
                wx + inset,
                ly,
                upperZ,
                0,
                ny,
                0
              );
              pushQuadVerts(
                wx + 1 - inset - railW,
                ly,
                zTop,
                wx + 1 - inset,
                ly,
                zTop,
                wx + 1 - inset,
                ly,
                upperZ,
                wx + 1 - inset - railW,
                ly,
                upperZ,
                0,
                ny,
                0
              );
              // Horizontal rungs
              for (let r = 0; r < rungCount; r++) {
                const rz = zTop + ((r + 0.5) / rungCount) * ladderSpan;
                pushQuadVerts(
                  wx + inset,
                  ly,
                  rz,
                  wx + 1 - inset,
                  ly,
                  rz,
                  wx + 1 - inset,
                  ly,
                  rz + rungH,
                  wx + inset,
                  ly,
                  rz + rungH,
                  0,
                  ny,
                  0
                );
              }
            } else {
              const lx = dir === 'W' ? wx + 0.06 : wx + 0.94;
              const nx = dir === 'W' ? -1 : 1;
              pushQuadVerts(
                lx,
                wy + inset,
                zTop,
                lx,
                wy + inset + railW,
                zTop,
                lx,
                wy + inset + railW,
                upperZ,
                lx,
                wy + inset,
                upperZ,
                nx,
                0,
                0
              );
              pushQuadVerts(
                lx,
                wy + 1 - inset - railW,
                zTop,
                lx,
                wy + 1 - inset,
                zTop,
                lx,
                wy + 1 - inset,
                upperZ,
                lx,
                wy + 1 - inset - railW,
                upperZ,
                nx,
                0,
                0
              );
              for (let r = 0; r < rungCount; r++) {
                const rz = zTop + ((r + 0.5) / rungCount) * ladderSpan;
                pushQuadVerts(
                  lx,
                  wy + inset,
                  rz,
                  lx,
                  wy + 1 - inset,
                  rz,
                  lx,
                  wy + 1 - inset,
                  rz + rungH,
                  lx,
                  wy + inset,
                  rz + rungH,
                  nx,
                  0,
                  0
                );
              }
            }
          }

          // Geometry-aware cliff skirt extrusion against 4 neighbors.
          // Respects per-geometry/per-tile `cliffEdges` ('auto' | 'all' | 'none' | { N, S, E, W })
          // and suppresses cliff walls blocking stair/ramp entries or exits.
          const zVoid = Number.isFinite(zone?.data?.voidZ)
            ? zone.data.voidZ
            : Number.isFinite(zone?.tileset?.voidZ)
              ? zone.tileset.voidZ
              : -2.0;
          const uvRect = resolveCliffUVRect(zone.tileset, lastTileId, lastTexId);
          const lowerUvRect = resolveLowerCliffUVRect(zone.tileset, lastTileId, lastTexId);
          const zS = j > 0 ? getCellTopZ(zone, i, j - 1) : zVoid;
          const zN = j < height - 1 ? getCellTopZ(zone, i, j + 1) : zVoid;
          const zW = i > 0 ? getCellTopZ(zone, i - 1, j) : zVoid;
          const zE = i < width - 1 ? getCellTopZ(zone, i + 1, j) : zVoid;

          const geomDef = zone.tileset?.geometry?.[lastTileId];
          const cliffConfig =
            cellAttr?.cliffEdges ??
            zone.tileset?.tileMetadata?.[lastTileId]?.cliffEdges ??
            geomDef?.cliffEdges ??
            'auto';

          // Map internal emitCliffQuad side labels ('S' = y/j-1 = map North,
          // 'N' = y+1/j+1 = map South) to canonical compass directions (N/S/E/W)
          // so geometry `cliffEdges` and `heightProfile.dir` align with map coordinates.
          const toMapSide = side => (side === 'S' ? 'N' : side === 'N' ? 'S' : side);

          const shouldEmitCliffSide = side => {
            const mapSide = toMapSide(side);
            if (cliffConfig === 'none' || cliffConfig === false) return false;
            if (cliffConfig && typeof cliffConfig === 'object') {
              if (cliffConfig[mapSide] === false) return false;
              if (cliffConfig[mapSide] === true) return true;
            }
            if (cliffConfig === 'all') return true;
            const hp = geomDef?.heightProfile;
            if (hp && (hp.mode === 'linear' || hp.mode === 'ramp')) {
              const dir = String(hp.dir || 'N').toUpperCase();
              const downhill = { N: 'S', S: 'N', E: 'W', W: 'E' }[dir];
              if (mapSide === downhill) return false;
            }
            if (cellAttr?.elevationType === 'stairs') {
              const dir = String(cellAttr.stairsDir || 'N').toUpperCase();
              const downhill = { N: 'S', S: 'N', E: 'W', W: 'E' }[dir];
              if (mapSide === downhill) return false;
            }
            return true;
          };

          const neighborClimbsIntoSide = (ni, nj, side) => {
            if (ni < 0 || nj < 0 || ni >= width || nj >= height) return false;
            const mapSide = toMapSide(side);
            const nAttr =
              typeof zone.getCellAttribute === 'function'
                ? zone.getCellAttribute(ni, nj)
                : Array.isArray(zone.attributes)
                  ? zone.attributes[nj]?.[ni]
                  : zone.attributes?.cells?.[nj]?.[ni];
            const requiredDir = { S: 'N', N: 'S', W: 'E', E: 'W' }[mapSide];
            if (nAttr?.elevationType === 'stairs') {
              return String(nAttr.stairsDir || 'N').toUpperCase() === requiredDir;
            }
            const nCell = zone.cells?.[nj * width + ni];
            const nGeom = Array.isArray(nCell) ? zone.tileset?.geometry?.[nCell[0]] : null;
            if (
              nGeom?.heightProfile &&
              (nGeom.heightProfile.mode === 'linear' || nGeom.heightProfile.mode === 'ramp')
            ) {
              return String(nGeom.heightProfile.dir || 'N').toUpperCase() === requiredDir;
            }
            return false;
          };

          const emitSide = (zBottom, side, ni, nj) => {
            if (!shouldEmitCliffSide(side)) return;
            if (cliffConfig === 'auto' && neighborClimbsIntoSide(ni, nj, side)) return;
            if (zTop <= zBottom + 0.001) return;
            const splitZ = 0.1;
            if (lowerUvRect && zBottom < splitZ - 0.001) {
              if (zTop > splitZ + 0.001) {
                emitCliffQuad(
                  wx,
                  wy,
                  zTop,
                  splitZ,
                  side,
                  uvRect,
                  0,
                  chunkVerts,
                  chunkTex,
                  chunkNorms,
                  chunkAO,
                  chunkEmissive
                );
                emitCliffQuad(
                  wx,
                  wy,
                  splitZ,
                  zBottom,
                  side,
                  lowerUvRect,
                  0,
                  chunkVerts,
                  chunkTex,
                  chunkNorms,
                  chunkAO,
                  chunkEmissive
                );
              } else {
                emitCliffQuad(
                  wx,
                  wy,
                  zTop,
                  zBottom,
                  side,
                  lowerUvRect,
                  0,
                  chunkVerts,
                  chunkTex,
                  chunkNorms,
                  chunkAO,
                  chunkEmissive
                );
              }
            } else {
              emitCliffQuad(
                wx,
                wy,
                zTop,
                zBottom,
                side,
                uvRect,
                0,
                chunkVerts,
                chunkTex,
                chunkNorms,
                chunkAO,
                chunkEmissive
              );
            }
          };

          emitSide(zS, 'S', i, j - 1);
          emitSide(zN, 'N', i, j + 1);
          emitSide(zW, 'W', i - 1, j);
          emitSide(zE, 'E', i + 1, j);
        }
      }

      if (chunkVerts.length > 0) {
        const texUsage =
          animatedCells.length > 0 ? gl.DYNAMIC_DRAW || gl.STATIC_DRAW : gl.STATIC_DRAW;
        const vPos = rm.createBuffer(new Float32Array(chunkVerts), gl.STATIC_DRAW, 3);
        const texData = new Float32Array(chunkTex);
        const vTex = rm.createBuffer(texData, texUsage, 2);
        const vNorm = rm.createBuffer(new Float32Array(chunkNorms), gl.STATIC_DRAW, 3);
        const vAO = rm.createBuffer(new Float32Array(chunkAO), gl.STATIC_DRAW, 1);
        const vEmissive = rm.createBuffer(new Float32Array(chunkEmissive), gl.STATIC_DRAW, 1);
        const bx = zone.bounds?.[0] || 0;
        const by = zone.bounds?.[1] || 0;
        chunks.push({
          cx,
          cy,
          center: [bx + (startX + endX) * 0.5, by + (startY + endY) * 0.5],
          radius: Math.hypot((endX - startX) * 0.5, (endY - startY) * 0.5),
          vPos,
          vTex,
          texData,
          vNorm,
          vAO,
          vEmissive,
          animatedCells,
          uw,
          vh,
          numItems: vPos.numItems,
        });
      }
    }
  }

  return chunks;
}

/**
 * Updates animated tile UVs in chunked meshes (supports frame lists & UV scroll).
 * @param {*} chunks - Chunks.
 * @param {Record<string, any>} tileset - Tileset.
 * @param {number} timeSec - Time sec.
 * @param {WebGLRenderingContext} gl - GL.
 */
export function updateAnimatedChunks(chunks, tileset, timeSec, gl) {
  if (!Array.isArray(chunks) || !gl) return;
  const sw = tileset?.sheetSize?.[0] || 256;
  const sh = tileset?.sheetSize?.[1] || 256;
  const ts = tileset?.tileSize || 16;
  const uw = ts / sw;
  const vh = ts / sh;

  for (const chunk of chunks) {
    if (!chunk?.animatedCells?.length || !chunk.texData || !chunk.vTex) continue;
    let dirty = false;
    const data = chunk.texData;

    for (const cell of chunk.animatedCells) {
      const { texStartIdx, count, baseCoords, baseCol, baseRow, spec } = cell;
      if (Array.isArray(spec.frames) && spec.frames.length > 0) {
        const fps = Number(spec.fps) || 4;
        const idx = Math.floor(timeSec * fps) % spec.frames.length;
        if (idx === cell.lastFrame) continue;
        cell.lastFrame = idx;
        const frame = spec.frames[idx];
        const col = Array.isArray(frame) ? frame[0] : (tileset?.textures?.[frame]?.[0] ?? baseCol);
        const row = Array.isArray(frame) ? frame[1] : (tileset?.textures?.[frame]?.[1] ?? baseRow);
        const du = (col - baseCol) * uw;
        const dv = (row - baseRow) * vh;
        for (let k = 0; k < count; k += 2) {
          data[texStartIdx + k] = baseCoords[k] + du;
          data[texStartIdx + k + 1] = baseCoords[k + 1] + dv;
        }
        dirty = true;
      } else if (Array.isArray(spec.scroll)) {
        const insetU = 0.25 / sw;
        const insetV = 0.25 / sh;
        const minU = baseCol * uw + insetU;
        const maxU = (baseCol + 1) * uw - insetU;
        const minV = baseRow * vh + insetV;
        const maxV = (baseRow + 1) * vh - insetV;
        const spanU = Math.max(1e-6, maxU - minU);
        const spanV = Math.max(1e-6, maxV - minV);
        const uPhase = (((spec.scroll[0] * timeSec) % 1) + 1) % 1;
        const vPhase = (((spec.scroll[1] * timeSec) % 1) + 1) % 1;
        for (let k = 0; k < count; k += 2) {
          const wrappedU =
            minU + ((((baseCoords[k] - minU + uPhase * spanU) % spanU) + spanU) % spanU);
          const wrappedV =
            minV + ((((baseCoords[k + 1] - minV + vPhase * spanV) % spanV) + spanV) % spanV);
          data[texStartIdx + k] = Math.min(maxU, Math.max(minU, wrappedU));
          data[texStartIdx + k + 1] = Math.min(maxV, Math.max(minV, wrappedV));
        }
        dirty = true;
      }
    }

    if (dirty && gl.bufferSubData) {
      gl.bindBuffer(gl.ARRAY_BUFFER, chunk.vTex);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }
  }
}

/**
 * Manages the RGBA8 multi-layer tactical overlay texture for a Zone.
 */
export class TileOverlayBuffer {
  /**
   * @param {number} width - Width.
   * @param {number} height - Height.
   */
  constructor(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.data = new Uint8Array(this.width * this.height * 4);
    this.dirty = true;
    this.glTexture = null;
  }

  /**
   * Clears layer.
   * @param {*} channel - Channel.
   */
  clearLayer(channel) {
    const offset = channel; // 0=Geo, 1=Move, 2=Attack, 3=Cursor
    if (offset < 0 || offset > 3) return;
    for (let i = offset; i < this.data.length; i += 4) {
      this.data[i] = 0;
    }
    this.dirty = true;
  }

  /**
   * Sets cell.
   * @param {number} x - X.
   * @param {number} y - Y.
   * @param {*} channel - Channel.
   * @param {*} value - Value.
   */
  setCell(x, y, channel, value) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height || channel < 0 || channel > 3) {
      return;
    }
    const idx = (y * this.width + x) * 4 + channel;
    this.data[idx] = value;
    this.dirty = true;
  }

  /**
   * Sets cells.
   * @param {Array} tiles - Tiles.
   * @param {*} channel - Channel.
   * @param {number} [value] - Value.
   */
  setCells(tiles, channel, value = 255) {
    this.clearLayer(channel);
    if (!Array.isArray(tiles)) return;
    for (const t of tiles) {
      const tx = t?.x !== undefined ? t.x : t?.[0];
      const ty = t?.y !== undefined ? t.y : t?.[1];
      if (typeof tx === 'number' && typeof ty === 'number') {
        this.setCell(Math.floor(tx), Math.floor(ty), channel, value);
      }
    }
  }

  /**
   * Synchronizes to GL.
   * @param {WebGLRenderingContext} gl - GL.
   * @returns {*|null}
   */
  syncToGL(gl) {
    if (!gl) return null;
    if (!this.glTexture) {
      this.glTexture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.glTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.dirty = true;
    }
    if (this.dirty) {
      gl.bindTexture(gl.TEXTURE_2D, this.glTexture);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        this.width,
        this.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        this.data
      );
      this.dirty = false;
    }
    return this.glTexture;
  }

  /**
   * Releases resources and cleans up state.
   * @param {WebGLRenderingContext} gl - GL.
   */
  dispose(gl) {
    if (this.glTexture && gl) {
      gl.deleteTexture(this.glTexture);
      this.glTexture = null;
    }
  }
}

/**
 * Lazily builds per-cell VBOs solely for the legacy GPU color-ID picker fallback
 * (`drawRow`/`drawCell`). Main terrain rendering always uses 16x16 merged chunks.
 * Uses `.push(...arr)` instead of O(K^2) `.concat()`.
 * @param {object} zone
 */
export function ensureZoneCellBuffers(zone) {
  if (!zone || zone.cellVertexPosBuf || !zone.cells || !zone.size) return;
  const width = zone.size[0];
  const height = zone.size[1];
  const rm = zone.engine?.renderManager;
  const gl = zone.engine?.gl;
  if (!rm || !gl || !zone.tileset) return;

  const posRows = Array.from({ length: height }, () => new Array(width));
  const texRows = Array.from({ length: height }, () => new Array(width));
  let k = 0;
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++, k++) {
      const cell = zone.cells[k];
      if (!cell || !Array.isArray(cell)) {
        posRows[j][i] = rm.createBuffer(new Float32Array(0), gl.STATIC_DRAW, 3);
        texRows[j][i] = rm.createBuffer(new Float32Array(0), gl.STATIC_DRAW, 2);
        continue;
      }
      const layers = Math.floor(cell.length / 3);
      const cellVertices = [];
      const cellTex = [];
      const heightOverride =
        zone.heights && zone.heights[j] && typeof zone.heights[j][i] === 'number'
          ? zone.heights[j][i]
          : null;
      for (let l = 0; l < layers; l++) {
        const tileId = cell[3 * l];
        const tileVariant = cell[3 * l + 1];
        const z = typeof cell[3 * l + 2] === 'number' ? cell[3 * l + 2] : 0;
        const tilePos = [zone.bounds[0] + i, zone.bounds[1] + j, z];
        const verts = zone.tileset.getTileVertices(tileId, tilePos, heightOverride);
        const tex = zone.tileset.getTileTexCoords(tileId, tileVariant);
        for (let v = 0; v < verts.length; v++) cellVertices.push(verts[v]);
        for (let t = 0; t < tex.length; t++) cellTex.push(tex[t]);
      }
      posRows[j][i] = rm.createBuffer(new Float32Array(cellVertices), gl.STATIC_DRAW, 3);
      texRows[j][i] = rm.createBuffer(new Float32Array(cellTex), gl.STATIC_DRAW, 2);
    }
  }
  zone.cellVertexPosBuf = posRows;
  zone.cellVertexTexBuf = texRows;
}
