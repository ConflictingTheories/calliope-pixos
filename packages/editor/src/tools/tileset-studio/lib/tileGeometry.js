/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – Tile geometry renderer
 * ---------------------------------------------------------------
 * Copyright (c) 2020-2026 Kyle Derby MacInnis
 *
 * Faithful, framework-free replays of the tile pipeline the ENGINE uses
 * (see UnifiedMapEditor.emitTile and mapDocument.textureCellUV):
 *
 *   tiles.json      { NAME: [geometry, texture, zOffset, geometry, texture, zOffset, …] }
 *   geometry.json   { GEO: { vertices: [ [ [x,y,z], [x,y,z], [x,y,z] ], … ],
 *                           surfaces: [ [ [u,v], [u,v], [u,v] ], … ] } }
 *   tileset.json    { tileSize, sheetSize:[w,h], textures: { NAME: [col,row] } }
 *
 * Every triangle is:
 *   position = vertex + (tileX, tileY, zOffset)        (Z-up: z is height)
 *   uv       = atlasCell(col,row).u0 + (cellSpan * surfaceU) …
 * where the surface UV is in CELL units (a wall face spanning two cells uses
 * v = 0..2), scaled by the single atlas cell. Multiple geometry layers stack
 * via zOffset so a wall (WALL_T + FLAT_ALL cap) is one 3D solid.
 *
 * The 3D preview projects this exact data with an orthographic, Z-up camera
 * matching WebGL3DCanvas (angleY = yaw, angleX = pitch), so what you see is
 * the geometry the map editor and engine draw — not a generic cube.
 */

/**
 * UV rectangle of one atlas cell, matching mapDocument.textureCellUV.
 * @param {Record<string, any>} tileset - Tileset.
 * @param {string} textureName - Texture name.
 * @param {number} imageSize - Image size.
 * @returns {Object|null}
 */
export function atlasCellUV(tileset, textureName, imageSize) {
  const pos = tileset?.textures?.[textureName];
  if (!Array.isArray(pos)) return null;
  const tileSize = Number(tileset?.tileSize) || 16;
  const sheet = Array.isArray(tileset?.sheetSize) ? tileset.sheetSize : [];
  const sheetW = Number(sheet[0]) || Number(imageSize?.[0]) || tileSize;
  const sheetH = Number(sheet[1]) || Number(imageSize?.[1]) || tileSize;
  const col = Number(pos[0]) || 0;
  const row = Number(pos[1]) || 0;
  return {
    u0: (col * tileSize) / sheetW,
    v0: (row * tileSize) / sheetH,
    u1: ((col + 1) * tileSize) / sheetW,
    v1: ((row + 1) * tileSize) / sheetH,
    // Span of one atlas cell in the sheet's UV space (surface UVs are in
    // cell units, so multiply the surface coordinate by this).
    cellU: tileSize / sheetW,
    cellV: tileSize / sheetH,
  };
}

/**
 * Expand a tiles.json tile into its textured triangles, exactly as
 * UnifiedMapEditor.emitTile does. Returns triangles (triangle soup) with
 * both world coordinates (origin-based, Z-up) and atlas UVs.
 *
 * @param {Object} tileDef   tiles[NAME] → flat triplet array
 * @param {Object} geometry  geometry.json object
 * @param {Record<string, any>} tileset   tileset.json object
 * @param {Object} [opts]
 * @param {[number,number]} [opts.imageSize] natural atlas size fallback
 * @returns {Array<{ tri: Array<[number,number,number]>, uv: Array<[number,number]> }>}
 */
export function buildTileTriangles(tileDef, geometry, tileset, { imageSize } = {}) {
  const out = [];
  if (!Array.isArray(tileDef)) return out;

  for (let i = 0; i < tileDef.length; i += 3) {
    const geometryName = tileDef[i];
    const textureName = tileDef[i + 1];
    const zOffset = Number(tileDef[i + 2]) || 0;
    const geom = geometry?.[geometryName];
    if (!geom || !Array.isArray(geom.vertices)) continue;
    const cell = textureName ? atlasCellUV(tileset, textureName, imageSize) : null;

    for (let t = 0; t < geom.vertices.length; t++) {
      const tri = geom.vertices[t];
      if (!Array.isArray(tri) || tri.length < 3) continue;
      const surface = geom.surfaces?.[t] || [
        [0, 0],
        [1, 0],
        [1, 1],
      ];
      const triOut = [];
      const uvOut = [];
      for (let j = 0; j < 3; j++) {
        const vx = Number(tri[j]?.[0]) || 0;
        const vy = Number(tri[j]?.[1]) || 0;
        const vz = Number(tri[j]?.[2]) || 0;
        triOut.push([vx, vy, vz + zOffset]);

        const su = Number(surface[j]?.[0]) || 0;
        const sv = Number(surface[j]?.[1]) || 0;
        if (cell) {
          uvOut.push([cell.u0 + cell.cellU * su, cell.v0 + cell.cellV * sv]);
        } else {
          // No texture mapped: keep the raw surface UV (untextured tint).
          uvOut.push([su, sv]);
        }
      }
      out.push({ tri: triOut, uv: uvOut });
    }
  }
  return out;
}

/**
 * An atlas cell in source pixels (for canvas image cropping).
 * @param {Record<string, any>} tileset - Tileset.
 * @param {string} textureName - Texture name.
 * @returns {Object|null}
 */
export function atlasCellRect(tileset, textureName) {
  const pos = tileset?.textures?.[textureName];
  if (!Array.isArray(pos)) return null;
  const tileSize = Number(tileset?.tileSize) || 16;
  return { x: pos[0] * tileSize, y: pos[1] * tileSize, w: tileSize, h: tileSize, tileSize };
}

/**
 * Camera matrices matching WebGL3DCanvas 3D mode: Z-up, polar camera.
 * angleY = yaw (rotation about +Z), angleX = pitch/elevation.
 * @returns {{ project: (p:[number,number,number]) => [number, number, number] }}
 * @param {{ angleY: any, angleX: any, distance?: number }} options - Options object.
 */
export function makeIsoCamera({ angleY, angleX, distance = 8 }) {
  const cz = Math.cos(angleX);
  const eye = [
    distance * cz * Math.cos(angleY),
    distance * cz * Math.sin(angleY),
    distance * Math.sin(angleX),
  ];
  // forward = target(0,0,0) - eye
  const fLen = Math.hypot(eye[0], eye[1], eye[2]) || 1;
  const f = [-eye[0] / fLen, -eye[1] / fLen, -eye[2] / fLen];
  const worldUp = [0, 0, 1];
  // right = normalize(cross(forward, worldUp))
  let rx = f[1] * worldUp[2] - f[2] * worldUp[1];
  let ry = f[2] * worldUp[0] - f[0] * worldUp[2];
  let rz = f[0] * worldUp[1] - f[1] * worldUp[0];
  const rLen = Math.hypot(rx, ry, rz) || 1;
  rx /= rLen;
  ry /= rLen;
  rz /= rLen;
  // up = cross(right, forward)
  const ux = ry * f[2] - rz * f[1];
  const uy = rz * f[0] - rx * f[2];
  const uz = rx * f[1] - ry * f[0];

  const project = p => {
    const dx = p[0] - eye[0];
    const dy = p[1] - eye[1];
    const dz = p[2] - eye[2];
    return [
      dx * rx + dy * ry + dz * rz,
      dx * ux + dy * uy + dz * uz,
      dx * f[0] + dy * f[1] + dz * f[2],
    ];
  };
  return { project, eye };
}

/**
 * Computes unit 3D face normal for a triangle `[a, b, c]`.
 * @param {Array<[number, number, number]>} tri
 * @returns {[number, number, number]}
 */
function triangleNormal(tri) {
  const [a, b, c] = tri;
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

/**
 * Paint the projected triangles onto a 2D canvas, textured from the atlas.
 *
 * Uses right-handed Z-up camera depth (`project(p)[2]` = distance along camera
 * forward ray, larger = farther) with back-to-front painter's sorting and true
 * normal-based directional shading so convex shapes never appear inverted or
 * drop textures at oblique angles.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array} triangles  output of buildTileTriangles
 * @param {Object} args { image, project, cx, cy, scale }
 */
export function paintTileTriangles(ctx, triangles, { image, project, cx, cy, scale }) {
  if (!ctx) return;

  const aw = image?.naturalWidth || image?.width || 0;
  const ah = image?.naturalHeight || image?.height || 0;

  const sunLen = Math.hypot(0.45, -0.55, 0.72) || 1;
  const lx = 0.45 / sunLen;
  const ly = -0.55 / sunLen;
  const lz = 0.72 / sunLen;

  // Painter's algorithm: draw back-to-front by camera depth (larger depth = farther).
  const ordered = triangles
    .map(t => {
      const p0 = project(t.tri[0]);
      const p1 = project(t.tri[1]);
      const p2 = project(t.tri[2]);
      const avgDepth = (p0[2] + p1[2] + p2[2]) / 3;
      const maxDepth = Math.max(p0[2], p1[2], p2[2]);
      const minDepth = Math.min(p0[2], p1[2], p2[2]);
      const sortDepth = avgDepth * 0.7 + maxDepth * 0.3;
      const pts = [
        [cx + p0[0] * scale, cy - p0[1] * scale],
        [cx + p1[0] * scale, cy - p1[1] * scale],
        [cx + p2[0] * scale, cy - p2[1] * scale],
      ];
      return { ...t, pts, minDepth, sortDepth };
    })
    .sort((a, b) => b.sortDepth - a.sortDepth || b.minDepth - a.minDepth);

  for (const { tri, uv, pts } of ordered) {
    // Skip degenerate edge-on slivers to avoid affine UV glitches
    const screenArea2 =
      (pts[1][0] - pts[0][0]) * (pts[2][1] - pts[0][1]) -
      (pts[2][0] - pts[0][0]) * (pts[1][1] - pts[0][1]);
    if (Math.abs(screenArea2) < 0.25) continue;

    // Expand clip polygon slightly from centroid to eliminate subpixel hairline cracks
    const mx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3;
    const my = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
    const expanded = pts.map(([px, py]) => {
      const dx = px - mx;
      const dy = py - my;
      const len = Math.hypot(dx, dy) || 1;
      return [px + (dx / len) * 0.35, py + (dy / len) * 0.35];
    });

    const path = (poly = pts) => {
      ctx.beginPath();
      ctx.moveTo(poly[0][0], poly[0][1]);
      ctx.lineTo(poly[1][0], poly[1][1]);
      ctx.lineTo(poly[2][0], poly[2][1]);
      ctx.closePath();
    };

    const [nx, ny, nz] = triangleNormal(tri);
    const ndotl = Math.abs(nx * lx + ny * ly + nz * lz);
    const shade = 0.62 + 0.38 * ndotl;

    path();
    ctx.fillStyle = `rgb(${Math.round(125 * shade)}, ${Math.round(136 * shade)}, ${Math.round(158 * shade)})`;
    ctx.fill();

    if (image && aw && ah) {
      const m = affineFromUV(uv, pts, aw, ah);
      if (m) {
        ctx.save();
        path(expanded);
        ctx.clip();
        ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, 0, 0);
        ctx.restore();
        if (shade < 0.96) {
          ctx.save();
          path();
          ctx.fillStyle = `rgba(10, 14, 28, ${Math.min(0.42, (1 - shade) * 0.78)})`;
          ctx.fill();
          ctx.restore();
        }
      }
    }

    path();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 0.75;
    ctx.stroke();
  }
}

/**
 * Affine transform (canvas a,b,c,d,e,f) mapping the atlas pixel points
 * (u*aw, v*ah) onto the destination screen points. v is measured from the TOP
 * of the atlas (row-down), matching how the atlas is stored on the canvas.
 * @param {*} uv - UV.
 * @param {*} pts - Pts.
 * @param {number} aw - Aw.
 * @param {number} ah - Ah.
 * @returns {Object|null}
 */
function affineFromUV(uv, pts, aw, ah) {
  const S = [
    [uv[0][0] * aw, uv[0][1] * ah],
    [uv[1][0] * aw, uv[1][1] * ah],
    [uv[2][0] * aw, uv[2][1] * ah],
  ];
  const s10x = S[1][0] - S[0][0];
  const s10y = S[1][1] - S[0][1];
  const s20x = S[2][0] - S[0][0];
  const s20y = S[2][1] - S[0][1];
  const det = s10x * s20y - s20x * s10y;
  if (Math.abs(det) < 1e-6) return null;
  const d10x = pts[1][0] - pts[0][0];
  const d10y = pts[1][1] - pts[0][1];
  const d20x = pts[2][0] - pts[0][0];
  const d20y = pts[2][1] - pts[0][1];
  const a = (d10x * s20y - d20x * s10y) / det;
  const c = (-d10x * s20x + d20x * s10x) / det;
  const b = (d10y * s20y - d20y * s10y) / det;
  const d = (-d10y * s20x + d20y * s10x) / det;
  const e = pts[0][0] - (a * S[0][0] + c * S[0][1]);
  const f = pts[0][1] - (b * S[0][0] + d * S[0][1]);
  return { a, b, c, d, e, f };
}

/**
 * Bounding box (world units) of a triangle list, for camera framing.
 * @param {Array} triangles - Triangles.
 * @returns {Object|null}
 */
export function trianglesBounds(triangles) {
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (const { tri } of triangles) {
    for (const [x, y, z] of tri) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, minZ, maxX, maxY, maxZ };
}
