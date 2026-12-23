/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * ZoneMeshElevation - Cliff skirt UV resolution, vertical cliff extrusion,
 * and multi-level elevation geometry (overpass/bridge, stairs, ladder) for ZoneMeshBuilder.
 */

const SIDE_NORMALS = {
  S: [0, -1, 0],
  N: [0, 1, 0],
  W: [-1, 0, 0],
  E: [1, 0, 0],
};

/**
 * Case-insensitive lookup helper inside a tileset dictionary.
 * @param {*} texMap - Tex map.
 * @param {string} key - Key.
 * @returns {*|null}
 */
export function lookupTextureOffset(texMap, key) {
  if (!texMap || !key) return null;
  if (texMap[key]) return texMap[key];
  const lower = String(key).toLowerCase();
  for (const k of Object.keys(texMap)) {
    if (k.toLowerCase() === lower) return texMap[k];
  }
  return null;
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
export function emitCliffQuad(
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

export function resolveLowerCliffUVRect(tileset, tileId, fallbackTexId) {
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
export function resolveCliffUVRect(tileset, tileId, fallbackTexId) {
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
 * Emits multi-level Overpass / Bridge / Stairs / Ladder geometry for a cell.
 * Skips emitting solid geometry when `cellAttr.invisible` is true.
 */
export function emitCellElevationGeometry({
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
}) {
  if (!cellAttr || cellAttr.invisible) return;

  if (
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
      chunkVerts.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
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
}

/**
 * Geometry-aware cliff skirt extrusion against 4 neighbors.
 * Respects per-geometry/per-tile `cliffEdges` ('auto' | 'all' | 'none' | { N, S, E, W })
 * and suppresses cliff walls blocking stair/ramp entries or exits.
 */
export function emitCellCliffSkirts({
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
}) {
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
