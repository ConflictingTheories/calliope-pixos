/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * ZoneMeshBuilder - Builds 16x16 chunked WebGL meshes for a Zone,
 * including per-vertex normals, vertex AO, emissive channels, animated
 * tile UV tracking, per-tile cliff textures, and tactical overlays.
 */
import {
  emitCellCliffSkirts,
  emitCellElevationGeometry,
  lookupTextureOffset,
} from './zoneMeshElevation.js';

export const CHUNK_SIZE = 16;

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
 * Resolves per-tile surface wetness & reflectiveness [0..1] for a tile or texture variant.
 * @param {Record<string, any>} tileset - Tileset.
 * @param {string} tileId - Tile ID.
 * @param {string} texId - Tex ID.
 * @returns {{ wetness: number, reflectiveness: number }}
 */
export function resolveSurface(tileset, tileId, texId) {
  const clamp01 = v => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
  const rawWet =
    tileset?.tileMetadata?.[tileId]?.wetness ??
    tileset?.tileMetadata?.[texId]?.wetness ??
    tileset?.wetness?.[texId];
  const rawRefl =
    tileset?.tileMetadata?.[tileId]?.reflectiveness ??
    tileset?.tileMetadata?.[texId]?.reflectiveness ??
    tileset?.reflectiveness?.[texId];
  return {
    wetness: typeof rawWet === 'number' ? clamp01(rawWet) : 0.0,
    reflectiveness: typeof rawRefl === 'number' ? clamp01(rawRefl) : 0.0,
  };
}

/**
 * Builds 16x16 chunked vertex, normal, UV, AO & emissive buffers for a Zone.
 * @param {object} zone
 * @returns {Array<object>}
 */
export function buildZoneChunks(zone) {
  const width = zone.size[0];
  const height = zone.size[1];
  const rm = zone.engine?.renderManager;
  const gl = zone.engine?.gl;
  if (!rm || !gl) return [];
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
      const chunkSurface = [];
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
            const surfaceVal = resolveSurface(zone.tileset, tileId, tileVariant);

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
              chunkSurface.push(surfaceVal.wetness, surfaceVal.reflectiveness);
            }
          }

          // Multi-level Overpass / Bridge / Stairs / Ladder geometry & cliff skirts
          const cellAttr =
            typeof zone.getCellAttribute === 'function'
              ? zone.getCellAttribute(i, j)
              : Array.isArray(zone.attributes)
                ? zone.attributes[j]?.[i]
                : zone.attributes?.cells?.[j]?.[i];
          emitCellElevationGeometry({
            zone,
            cellAttr,
            wx,
            wy,
            zTop,
            lastTileId,
            lastTexId,
            chunkVerts,
            chunkTex,
            chunkNorms,
            chunkAO,
            chunkEmissive,
          });
          emitCellCliffSkirts({
            zone,
            i,
            j,
            width,
            height,
            wx,
            wy,
            zTop,
            lastTileId,
            lastTexId,
            cellAttr,
            getCellTopZ,
            chunkVerts,
            chunkTex,
            chunkNorms,
            chunkAO,
            chunkEmissive,
          });
          while (chunkSurface.length < chunkEmissive.length * 2) chunkSurface.push(0.0, 0.0);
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
        const vSurface = rm.createBuffer(new Float32Array(chunkSurface), gl.STATIC_DRAW, 2);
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
          vSurface,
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
