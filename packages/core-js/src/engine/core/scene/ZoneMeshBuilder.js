/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * ZoneMeshBuilder - Builds 16x16 chunked WebGL meshes for a Zone,
 * including automatic vertical cliff/skirt extrusion for heights.json
 * elevation deltas and multi-channel tactical tile overlay textures.
 */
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
 * Emits vertical cliff skirt quads between (x, y, zTop) and lower neighbor zBottom.
 * @param {number} x - World X of cell
 * @param {number} y - World Y of cell
 * @param {number} zTop - Higher Z
 * @param {number} zBottom - Lower Z
 * @param {'N'|'S'|'E'|'W'} side - Which edge of the cell faces the lower neighbor
 * @param {number[]} uvRect - [u0, v0, u1, v1] for cliff texture
 * @param {number[]} outVerts
 * @param {number[]} outTex
 */
function emitCliffQuad(x, y, zTop, zBottom, side, uvRect, outVerts, outTex) {
  if (zTop <= zBottom + 0.001) return;
  const [u0, v0, u1, v1] = uvRect;
  const span = Math.max(1, Math.ceil(zTop - zBottom));
  const stepZ = (zTop - zBottom) / span;

  for (let s = 0; s < span; s++) {
    const zb = zBottom + s * stepZ;
    const zt = zb + stepZ;
    let p0, p1, p2, p3;
    if (side === 'S') {
      // y edge (facing -Y)
      p0 = [x, y, zb];
      p1 = [x + 1, y, zb];
      p2 = [x + 1, y, zt];
      p3 = [x, y, zt];
    } else if (side === 'N') {
      // y + 1 edge (facing +Y)
      p0 = [x + 1, y + 1, zb];
      p1 = [x, y + 1, zb];
      p2 = [x, y + 1, zt];
      p3 = [x + 1, y + 1, zt];
    } else if (side === 'W') {
      // x edge (facing -X)
      p0 = [x, y + 1, zb];
      p1 = [x, y, zb];
      p2 = [x, y, zt];
      p3 = [x, y + 1, zt];
    } else {
      // 'E': x + 1 edge (facing +X)
      p0 = [x + 1, y, zb];
      p1 = [x + 1, y + 1, zb];
      p2 = [x + 1, y + 1, zt];
      p3 = [x + 1, y, zt];
    }

    // Two triangles: p0-p1-p2 and p0-p2-p3
    outVerts.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    outTex.push(u0, v1, u1, v1, u1, v0, u0, v1, u1, v0, u0, v0);
  }
}

/**
 * Resolves a [u0, v0, u1, v1] UV rectangle for cliff walls from the tileset.
 * Prefers a 'cliff' or 'wall' texture entry if present, otherwise uses the cell's texture.
 */
function resolveCliffUVRect(tileset, fallbackTexId) {
  const texMap = tileset?.textures || {};
  const texOffset = texMap['cliff'] ||
    texMap['wall'] ||
    texMap['WALL_L'] ||
    texMap[fallbackTexId] || [0, 0];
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
 * Builds 16x16 chunked vertex & texture buffers for a Zone.
 * @param {object} zone
 * @returns {Array<{cx:number, cy:number, vPos:object, vTex:object, numItems:number}>}
 */
export function buildZoneChunks(zone) {
  const width = zone.size[0];
  const height = zone.size[1];
  const rm = zone.engine.renderManager;
  const gl = zone.engine.gl;
  const chunksX = Math.ceil(width / CHUNK_SIZE);
  const chunksY = Math.ceil(height / CHUNK_SIZE);
  const chunks = [];

  for (let cy = 0; cy < chunksY; cy++) {
    for (let cx = 0; cx < chunksX; cx++) {
      const startX = cx * CHUNK_SIZE;
      const startY = cy * CHUNK_SIZE;
      const endX = Math.min(startX + CHUNK_SIZE, width);
      const endY = Math.min(startY + CHUNK_SIZE, height);

      const chunkVerts = [];
      const chunkTex = [];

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

          let lastTexId = 0;
          for (let l = 0; l < layers; l++) {
            const tileId = cell[3 * l];
            const tileVariant = cell[3 * l + 1];
            lastTexId = tileVariant;
            let z = cell[3 * l + 2];
            if (typeof z !== 'number') z = 0;
            const tilePos = [zone.bounds[0] + i, zone.bounds[1] + j, z];
            const verts = zone.tileset.getTileVertices(tileId, tilePos, heightOverride);
            const tcoords = zone.tileset.getTileTexCoords(tileId, tileVariant);
            for (let v = 0; v < verts.length; v++) chunkVerts.push(verts[v]);
            for (let t = 0; t < tcoords.length; t++) chunkTex.push(tcoords[t]);
          }

          // Auto-skirt cliff extrusion against 4 neighbors (outer map edges drop to zVoid = -2.0)
          const zVoid = -2.0;
          const zTop = getCellTopZ(zone, i, j);
          const wx = zone.bounds[0] + i;
          const wy = zone.bounds[1] + j;
          const uvRect = resolveCliffUVRect(zone.tileset, lastTexId);
          const zS = j > 0 ? getCellTopZ(zone, i, j - 1) : zVoid;
          const zN = j < height - 1 ? getCellTopZ(zone, i, j + 1) : zVoid;
          const zW = i > 0 ? getCellTopZ(zone, i - 1, j) : zVoid;
          const zE = i < width - 1 ? getCellTopZ(zone, i + 1, j) : zVoid;

          if (zTop > zS) emitCliffQuad(wx, wy, zTop, zS, 'S', uvRect, chunkVerts, chunkTex);
          if (zTop > zN) emitCliffQuad(wx, wy, zTop, zN, 'N', uvRect, chunkVerts, chunkTex);
          if (zTop > zW) emitCliffQuad(wx, wy, zTop, zW, 'W', uvRect, chunkVerts, chunkTex);
          if (zTop > zE) emitCliffQuad(wx, wy, zTop, zE, 'E', uvRect, chunkVerts, chunkTex);
        }
      }

      if (chunkVerts.length > 0) {
        const vPos = rm.createBuffer(new Float32Array(chunkVerts), gl.STATIC_DRAW, 3);
        const vTex = rm.createBuffer(new Float32Array(chunkTex), gl.STATIC_DRAW, 2);
        chunks.push({ cx, cy, vPos, vTex, numItems: vPos.numItems });
      }
    }
  }

  return chunks;
}

/**
 * Manages the RGBA8 multi-layer tactical overlay texture for a Zone.
 */
export class TileOverlayBuffer {
  constructor(width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.data = new Uint8Array(this.width * this.height * 4);
    this.dirty = true;
    this.glTexture = null;
  }

  clearLayer(channel) {
    const offset = channel; // 0=Geo, 1=Move, 2=Attack, 3=Cursor
    for (let i = offset; i < this.data.length; i += 4) {
      this.data[i] = 0;
    }
    this.dirty = true;
  }

  setCell(x, y, channel, value) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const idx = (y * this.width + x) * 4 + channel;
    if (this.data[idx] !== value) {
      this.data[idx] = value;
      this.dirty = true;
    }
  }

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

  dispose(gl) {
    if (gl && this.glTexture) {
      gl.deleteTexture(this.glTexture);
      this.glTexture = null;
    }
  }
}
