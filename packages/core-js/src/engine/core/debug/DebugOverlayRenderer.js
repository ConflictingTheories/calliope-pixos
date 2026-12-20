/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * DebugOverlayRenderer — Shared WebGL 3D debug & editor overlay renderer.
 *
 * Uses core-js's canonical `vs.js` / `fs.js` shader program so both the live
 * runtime engine (`renderManager.debugOverlay`) and the Studio Editor viewport
 * (`UnifiedViewportRenderer`) share identical overlay primitives, gizmos,
 * trigger volume visualizers, and cell-attribute / ground-shadow previews.
 */

import { inBounds, getEffectiveCellTopZ } from '../render/ViewportMeshBuilder.js';

export const GEO_COLOR_RGB = {
  red: [0.95, 0.28, 0.28],
  blue: [0.25, 0.56, 0.96],
  green: [0.24, 0.84, 0.45],
  yellow: [0.96, 0.82, 0.24],
  purple: [0.74, 0.42, 0.96],
  aqua: [0.22, 0.88, 0.92],
  null: [0.78, 0.78, 0.84],
};

/**
 * Per-layer 3D marker token colors matching the Scene & Layers outliner categories:
 * objects (sky blue), sprites (emerald), portals (purple), animatedTiles (amber),
 * lights (ember orange), effects (prism magenta).
 */
export const LAYER_MARKER_COLORS = {
  objects: [0.35, 0.72, 1.0],
  sprites: [0.24, 0.84, 0.5],
  portals: [0.75, 0.48, 0.99],
  animatedTiles: [0.98, 0.78, 0.24],
  lights: [1.0, 0.54, 0.28],
  effects: [0.88, 0.34, 0.99],
};

/**
 * Returns true if a sprite definition represents a zone portal.
 * @param {Record<string, any>} sprite
 * @returns {boolean}
 */
export function isPortalSprite(sprite) {
  return (
    Boolean(sprite) &&
    ((Array.isArray(sprite.zones) && sprite.zones.length > 0) || sprite.type === 'furniture/portal')
  );
}

/**
 * Computes unit surface normal for a triangle (a, b, c).
 * @param {number[]} a
 * @param {number[]} b
 * @param {number[]} c
 * @returns {number[]}
 */
export function faceNormal(a, b, c) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [
    ab[1] * ac[2] - ab[2] * ac[1],
    ab[2] * ac[0] - ab[0] * ac[2],
    ab[0] * ac[1] - ab[1] * ac[0],
  ];
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / len, n[1] / len, n[2] / len];
}

/**
 * Unit cube (36 vertices) used for placement markers, halos, and AABB volumes.
 * @returns {{ positions: Float32Array, normals: Float32Array }}
 */
export function buildUnitCube() {
  const s = 0.5;
  const faces = [
    [
      [-s, -s, s],
      [s, -s, s],
      [s, s, s],
      [-s, s, s],
    ],
    [
      [s, -s, -s],
      [-s, -s, -s],
      [-s, s, -s],
      [s, s, -s],
    ],
    [
      [-s, s, -s],
      [-s, s, s],
      [s, s, s],
      [s, s, -s],
    ],
    [
      [-s, -s, s],
      [-s, -s, -s],
      [s, -s, -s],
      [s, -s, s],
    ],
    [
      [s, -s, s],
      [s, -s, -s],
      [s, s, -s],
      [s, s, s],
    ],
    [
      [-s, -s, -s],
      [-s, -s, s],
      [-s, s, s],
      [-s, s, -s],
    ],
  ];
  const positions = [];
  const normals = [];
  for (const face of faces) {
    const [a, b, c, d] = face;
    const n = faceNormal(a, b, c);
    for (const v of [a, b, c, a, c, d]) {
      positions.push(v[0], v[1], v[2]);
      normals.push(n[0], n[1], n[2]);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
  };
}

export const MARKER_CUBE = buildUnitCube();

/**
 * Faceted octahedral diamond token (24 vertices, 8 triangles) for crisp, readable
 * 3D entity marker tokens (sprites, portals, lights, emitters, objects).
 * Spans [-0.5, 0.5] on X/Y/Z with crisp per-face normals.
 * @returns {{ positions: Float32Array, normals: Float32Array }}
 */
export function buildMarkerDiamond() {
  const top = [0, 0, 0.5];
  const bot = [0, 0, -0.5];
  const ring = [
    [0.5, 0, 0],
    [0, 0.5, 0],
    [-0.5, 0, 0],
    [0, -0.5, 0],
  ];
  const tris = [
    [ring[0], ring[1], top],
    [ring[1], ring[2], top],
    [ring[2], ring[3], top],
    [ring[3], ring[0], top],
    [ring[1], ring[0], bot],
    [ring[2], ring[1], bot],
    [ring[3], ring[2], bot],
    [ring[0], ring[3], bot],
  ];
  const positions = [];
  const normals = [];
  for (const [a, b, c] of tris) {
    const n = faceNormal(a, b, c);
    for (const v of [a, b, c]) {
      positions.push(v[0], v[1], v[2]);
      normals.push(n[0], n[1], n[2]);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
  };
}

export const MARKER_DIAMOND = buildMarkerDiamond();

/**
 * Ensures dynamic scratch VBOs exist on `state.scratch` for the given GL context.
 * @param {Object} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 */
export function ensureScratchBuffers(state, gl) {
  const s = state.scratch;
  if (s.buffers && s.gl === gl) return s.buffers;
  s.gl = gl;
  s.buffers = {
    position: gl.createBuffer(),
    normal: gl.createBuffer(),
    uv: gl.createBuffer(),
  };
  return s.buffers;
}

/**
 * Uploads dynamic triangle arrays into scratch VBOs and binds canonical `vs.js` attributes.
 * @param {Object} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Object} info - Canonical program location handle (aVertexPosition, aVertexNormal, aTextureCoord)
 * @param {Float32Array} positions
 * @param {Float32Array} normals
 * @param {Float32Array} uvs
 */
export function bindScratchTriangleBuffers(state, gl, info, positions, normals, uvs) {
  const buffers = ensureScratchBuffers(state, gl);
  if (info.aVertexPosition !== -1 && info.aVertexPosition !== undefined) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(info.aVertexPosition);
    gl.vertexAttribPointer(info.aVertexPosition, 3, gl.FLOAT, false, 0, 0);
  }
  if (info.aVertexNormal !== -1 && info.aVertexNormal !== undefined) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.normal);
    gl.bufferData(gl.ARRAY_BUFFER, normals, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(info.aVertexNormal);
    gl.vertexAttribPointer(info.aVertexNormal, 3, gl.FLOAT, false, 0, 0);
  }
  if (info.aTextureCoord !== -1 && info.aTextureCoord !== undefined) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.uv);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(info.aTextureCoord);
    gl.vertexAttribPointer(info.aTextureCoord, 2, gl.FLOAT, false, 0, 0);
  }
}

/**
 * Draws a 3D marker (cube or faceted diamond token) centered on tile (x + 0.5, y + 0.5)
 * resting at elevation z using the canonical shader.
 * @param {Object} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Object} info
 * @param {number[]} pos
 * @param {number[]} color
 * @param {{ size?: number, height?: number, alpha?: number, unlit?: boolean, shape?: 'cube'|'diamond', centered?: boolean }} [sizeOpts]
 */
export function renderDebugMarker(state, gl, info, pos, color, sizeOpts = {}) {
  const [x = 0, y = 0, z = 0] = Array.isArray(pos) ? pos : [];
  const size = sizeOpts?.size ?? 0.3;
  const height = sizeOpts?.height ?? 0.6;
  const alpha = sizeOpts?.alpha ?? 1.0;
  const unlit = Boolean(sizeOpts?.unlit);
  const geom = sizeOpts?.shape === 'diamond' ? MARKER_DIAMOND : MARKER_CUBE;
  const offsetXY = sizeOpts?.centered ? 0 : 0.5;
  const scratch = state.scratch;
  const vCount = geom.positions.length / 3;

  for (let i = 0; i < vCount; i++) {
    scratch.positions[i * 3] = geom.positions[i * 3] * size + x + offsetXY;
    scratch.positions[i * 3 + 1] = geom.positions[i * 3 + 1] * size + y + offsetXY;
    scratch.positions[i * 3 + 2] = geom.positions[i * 3 + 2] * height + z + height / 2;
    scratch.normals[i * 3] = geom.normals[i * 3];
    scratch.normals[i * 3 + 1] = geom.normals[i * 3 + 1];
    scratch.normals[i * 3 + 2] = geom.normals[i * 3 + 2];
    scratch.uvs[i * 2] = 0;
    scratch.uvs[i * 2 + 1] = 0;
  }

  if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
  if (info.useDiffuse) gl.uniform1f(info.useDiffuse, 0.0);
  if (info.uDiffuse) gl.uniform3f?.(info.uDiffuse, color[0], color[1], color[2]);
  if (info.colorMultiplier) gl.uniform4f?.(info.colorMultiplier, 1.0, 1.0, 1.0, alpha);
  if (info.uUnlit) gl.uniform1f(info.uUnlit, unlit ? 1.0 : 0.0);

  bindScratchTriangleBuffers(
    state,
    gl,
    info,
    scratch.positions.subarray(0, vCount * 3),
    scratch.normals.subarray(0, vCount * 3),
    scratch.uvs.subarray(0, vCount * 2)
  );
  gl.drawArrays(gl.TRIANGLES, 0, vCount);

  if (unlit && info.uUnlit) gl.uniform1f(info.uUnlit, 0.0);
  if (alpha !== 1.0 && info.colorMultiplier)
    gl.uniform4f?.(info.colorMultiplier, 1.0, 1.0, 1.0, 1.0);
}

/**
 * Draws an arbitrary axis-aligned box centered at `center` with dimensions `extents`.
 * @param {Object} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Object} info
 * @param {number[]} center
 * @param {number[]} extents
 * @param {number[]} color
 * @param {number} [alpha=0.28]
 * @param {boolean} [unlit=true]
 */
export function renderDebugBox(
  state,
  gl,
  info,
  center,
  extents,
  color,
  alpha = 0.28,
  unlit = true
) {
  const [cx = 0, cy = 0, cz = 0] = Array.isArray(center) ? center : [];
  const [sx = 1, sy = 1, sz = 1] = Array.isArray(extents) ? extents : [];
  const scratch = state.scratch;
  const vCount = MARKER_CUBE.positions.length / 3;

  for (let i = 0; i < vCount; i++) {
    scratch.positions[i * 3] = MARKER_CUBE.positions[i * 3] * sx + cx;
    scratch.positions[i * 3 + 1] = MARKER_CUBE.positions[i * 3 + 1] * sy + cy;
    scratch.positions[i * 3 + 2] = MARKER_CUBE.positions[i * 3 + 2] * sz + cz;
    scratch.normals[i * 3] = MARKER_CUBE.normals[i * 3];
    scratch.normals[i * 3 + 1] = MARKER_CUBE.normals[i * 3 + 1];
    scratch.normals[i * 3 + 2] = MARKER_CUBE.normals[i * 3 + 2];
    scratch.uvs[i * 2] = 0;
    scratch.uvs[i * 2 + 1] = 0;
  }

  if (info.useSampler) gl.uniform1f(info.useSampler, 0.0);
  if (info.useDiffuse) gl.uniform1f(info.useDiffuse, 0.0);
  if (info.uDiffuse) gl.uniform3f?.(info.uDiffuse, color[0], color[1], color[2]);
  if (info.colorMultiplier) gl.uniform4f?.(info.colorMultiplier, 1.0, 1.0, 1.0, alpha);
  if (info.uUnlit) gl.uniform1f(info.uUnlit, unlit ? 1.0 : 0.0);

  bindScratchTriangleBuffers(
    state,
    gl,
    info,
    scratch.positions.subarray(0, vCount * 3),
    scratch.normals.subarray(0, vCount * 3),
    scratch.uvs.subarray(0, vCount * 2)
  );
  gl.drawArrays(gl.TRIANGLES, 0, vCount);

  if (unlit && info.uUnlit) gl.uniform1f(info.uUnlit, 0.0);
  if (alpha !== 1.0 && info.colorMultiplier)
    gl.uniform4f?.(info.colorMultiplier, 1.0, 1.0, 1.0, 1.0);
}

/**
 * Draws a trigger volume (AABB or cylinder bounding box) as a translucent debug box.
 * @param {Object} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Object} info
 * @param {Record<string, any>} vol
 * @param {number[]} [color=[0.96, 0.36, 0.72]]
 * @param {number} [alpha=0.28]
 */
export function renderTriggerVolume(
  state,
  gl,
  info,
  vol,
  color = [0.96, 0.36, 0.72],
  alpha = 0.28
) {
  if (!vol || typeof vol !== 'object') return;
  let minX, minY, minZ, maxX, maxY, maxZ;
  if (vol.shape === 'cylinder' && Array.isArray(vol.center)) {
    const r = Math.max(0.25, Number(vol.radius) || 1);
    minX = (vol.center[0] ?? 0) - r;
    maxX = (vol.center[0] ?? 0) + r;
    minY = (vol.center[1] ?? 0) - r;
    maxY = (vol.center[1] ?? 0) + r;
    minZ = Number.isFinite(vol.zMin) ? vol.zMin : (vol.center[2] ?? 0);
    maxZ = Number.isFinite(vol.zMax) ? vol.zMax : minZ + 2;
  } else if (Array.isArray(vol.min) && Array.isArray(vol.max)) {
    minX = Number(vol.min[0]) || 0;
    minY = Number(vol.min[1]) || 0;
    minZ = Number(vol.min[2]) || 0;
    maxX = Number(vol.max[0]) || minX + 1;
    maxY = Number(vol.max[1]) || minY + 1;
    maxZ = Number(vol.max[2]) || minZ + 1;
  } else {
    return;
  }
  const sx = Math.max(0.2, Math.abs(maxX - minX));
  const sy = Math.max(0.2, Math.abs(maxY - minY));
  const sz = Math.max(0.2, Math.abs(maxZ - minZ));
  renderDebugBox(
    state,
    gl,
    info,
    [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
    [sx, sy, sz],
    color,
    alpha,
    true
  );
}

/**
 * Renders all Studio Editor / scene debug overlays (missing cells, hover/select
 * halos, cell attributes, ground contact shadows, entity/light/emitter markers,
 * and trigger volumes) using the canonical shader program.
 * @param {Object} state
 * @param {WebGLRenderingContext|WebGL2RenderingContext} gl
 * @param {Object} info
 * @param {Object} scene
 * @param {Function} [renderModelMesh] - Optional callback `(obj, mesh, isSelected) => void`
 * @param {Function} [renderSpriteMesh] - Optional callback `(entity, spritePreview, isSelected) => boolean`
 */
export function renderEditorOverlays(
  state,
  gl,
  info,
  scene,
  renderModelMesh = null,
  renderSpriteMesh = null
) {
  const {
    cells = [],
    heights = [],
    attributes = [],
    selectedCell = null,
    hoveredCell = null,
    hoveredEntity = null,
    editorMode = 'tiles',
    currentTool = 'paint',
    currentHeight = 0,
    placementSnapPreset = 'floor_center',
    selectedSprite = null,
    selectedObject = null,
    selectedLight = null,
    tiles = {},
    geometry = {},
    sprites = [],
    objects = [],
    animatedTiles = [],
    lights = [],
    atmosphere = null,
    shadowsEnabled = true,
    emitters = [],
    decals = [],
    triggerVolumes = [],
    reverbZones = [],
    modelMeshCache = null,
    spritePreviewCache = null,
    markerVisibility = null,
  } = scene;

  const showMarkers = layerKey => markerVisibility?.[layerKey] !== false;

  // Disable grid/heatmap while rendering overlay gizmos
  if (info.uShowGrid) gl.uniform1f(info.uShowGrid, 0.0);
  if (info.uHeightHeatmap) gl.uniform1f(info.uHeightHeatmap, 0.0);

  for (const [mx, my, mz] of state.staticMesh?.missingCells || []) {
    renderDebugMarker(state, gl, info, [mx, my, mz + 0.04], [0.95, 0.25, 0.25], {
      size: 0.72,
      height: 0.14,
    });
  }

  // Mode-aware hovered cell footprint & snap ghost preview
  if (hoveredCell && inBounds(cells, hoveredCell.x, hoveredCell.y)) {
    const hz = Math.max(
      0,
      getEffectiveCellTopZ(cells, heights, tiles, geometry, hoveredCell.x, hoveredCell.y)
    );
    const isErase = editorMode === 'tiles' && currentTool === 'erase';
    const isHeight = editorMode === 'tiles' && currentTool === 'height';
    const footprintColor = isErase
      ? [0.95, 0.34, 0.34]
      : isHeight
        ? [0.98, 0.78, 0.25]
        : [0.31, 0.76, 0.97];
    renderDebugMarker(state, gl, info, [hoveredCell.x, hoveredCell.y, hz + 0.025], footprintColor, {
      size: 0.98,
      height: 0.05,
      alpha: isErase ? 0.55 : 0.42,
      unlit: true,
    });
    // Elevation brush ghost plate showing target height delta
    if (editorMode === 'tiles' && (isHeight || currentTool === 'paint')) {
      const targetZ = Math.max(0, Number(currentHeight) || 0);
      if (Math.abs(targetZ - hz) > 0.05) {
        renderDebugMarker(
          state,
          gl,
          info,
          [hoveredCell.x, hoveredCell.y, targetZ + 0.02],
          isHeight ? [0.98, 0.82, 0.32] : [0.38, 0.85, 0.98],
          {
            size: 0.88,
            height: 0.04,
            alpha: 0.35,
            unlit: true,
          }
        );
      }
    }
    // Placement snap ghost marker for sprites, portals, objects, lights, and animated decor
    if (
      editorMode === 'sprites' ||
      editorMode === 'portals' ||
      editorMode === 'objects' ||
      editorMode === 'lights' ||
      editorMode === 'animatedTiles'
    ) {
      const snapOffsets = {
        north_wall: [0, 0.34],
        south_wall: [0, -0.34],
        east_wall: [0.34, 0],
        west_wall: [-0.34, 0],
      };
      const [ox, oy] = snapOffsets[placementSnapPreset] || [0, 0];
      const ghostColor = LAYER_MARKER_COLORS[editorMode] || LAYER_MARKER_COLORS.lights;
      const ghostZ = Math.max(hz, Number(currentHeight) || 0);
      renderDebugMarker(
        state,
        gl,
        info,
        [hoveredCell.x + ox, hoveredCell.y + oy, ghostZ + 0.02],
        ghostColor,
        {
          size: 0.46,
          height: 0.03,
          alpha: 0.45,
          unlit: true,
        }
      );
      renderDebugMarker(
        state,
        gl,
        info,
        [hoveredCell.x + ox, hoveredCell.y + oy, ghostZ + 0.18],
        ghostColor,
        {
          size: 0.3,
          height: 0.42,
          alpha: 0.65,
          unlit: true,
          shape: 'diamond',
        }
      );
    }
  }

  // Selected cell halo
  if (selectedCell && inBounds(cells, selectedCell.x, selectedCell.y)) {
    const sz = Math.max(
      0,
      getEffectiveCellTopZ(cells, heights, tiles, geometry, selectedCell.x, selectedCell.y)
    );
    renderDebugMarker(
      state,
      gl,
      info,
      [selectedCell.x, selectedCell.y, sz + 0.04],
      [1.0, 0.85, 0.25],
      {
        size: 0.94,
        height: 0.08,
      }
    );
  }

  // Cell attribute overlays
  for (let ay = 0; ay < attributes.length; ay++) {
    const row = attributes[ay];
    if (!Array.isArray(row)) continue;
    for (let ax = 0; ax < row.length; ax++) {
      const attr = row[ax];
      if (!attr) continue;
      const az = Math.max(0, getEffectiveCellTopZ(cells, heights, tiles, geometry, ax, ay));
      if (attr.geoColor && GEO_COLOR_RGB[attr.geoColor]) {
        renderDebugMarker(state, gl, info, [ax, ay, az + 0.015], GEO_COLOR_RGB[attr.geoColor], {
          size: 0.86,
          height: 0.02,
        });
      }
      if (attr.walkable === false) {
        renderDebugMarker(state, gl, info, [ax, ay, az + 0.032], [0.92, 0.22, 0.22], {
          size: 0.42,
          height: 0.035,
        });
      }
      if (attr.basePanel) {
        renderDebugMarker(state, gl, info, [ax, ay, az + 0.05], [0.22, 0.88, 0.98], {
          size: 0.62,
          height: 0.045,
        });
      }
      if (
        attr.invisible &&
        (attr.elevationType === 'overpass' || attr.elevationType === 'bridge') &&
        typeof attr.upperZ === 'number'
      ) {
        renderDebugMarker(state, gl, info, [ax, ay, attr.upperZ], [0.32, 0.88, 0.95], {
          size: 0.9,
          height: 0.03,
        });
      }
    }
  }

  // Ground contact shadow preview decals
  const shadowCfg =
    typeof atmosphere?.shadows === 'boolean'
      ? { enabled: atmosphere.shadows }
      : atmosphere?.shadows && typeof atmosphere.shadows === 'object'
        ? atmosphere.shadows
        : { enabled: true };
  const shadowsOn = shadowsEnabled !== false && shadowCfg.enabled !== false;
  const shadowStrength = Math.max(0, Math.min(1, Number(shadowCfg.strength ?? 0.55)));
  const isPixelVfxShadow = shadowCfg.spriteShadowMode === 'pixel-vfx';
  const sunDirRaw = Array.isArray(atmosphere?.sunDirection)
    ? atmosphere.sunDirection
    : [0.45, -0.55, 0.72];
  const sunZ = Math.max(0.25, Math.abs(sunDirRaw[2] ?? 0.72));
  const maxStretch = Number(shadowCfg.pixelVfx?.maxStretch ?? 2.2);
  const castOx = Math.max(-maxStretch, Math.min(maxStretch, -(sunDirRaw[0] ?? 0.45) / sunZ)) * 0.28;
  const castOy =
    Math.max(-maxStretch, Math.min(maxStretch, -(sunDirRaw[1] ?? -0.55) / sunZ)) * 0.28;

  const renderGroundShadow = (pos, radius, isPixelStyle) => {
    if (!shadowsOn || shadowStrength <= 0.01 || !Array.isArray(pos)) return;
    const rawX = pos[0] ?? 0;
    const rawY = pos[1] ?? 0;
    let baseZ = pos[2];
    if (typeof baseZ !== 'number' || !Number.isFinite(baseZ)) {
      const topZ = getEffectiveCellTopZ(
        cells,
        heights,
        tiles,
        geometry,
        Math.floor(rawX),
        Math.floor(rawY)
      );
      baseZ = topZ <= -1.99 ? 0 : topZ;
    }
    const sx = rawX + castOx;
    const sy = rawY + castOy;
    const sz = baseZ + 0.012;
    const alpha = shadowStrength * (isPixelStyle ? 0.85 : 0.72);
    if (isPixelStyle) {
      renderDebugMarker(state, gl, info, [sx, sy, sz], [0.06, 0.06, 0.1], {
        size: radius * 1.15,
        height: 0.01,
        alpha,
        unlit: true,
      });
      renderDebugMarker(state, gl, info, [sx, sy, sz + 0.002], [0.03, 0.03, 0.06], {
        size: radius * 0.78,
        height: 0.01,
        alpha,
        unlit: true,
      });
    } else {
      renderDebugMarker(state, gl, info, [sx, sy, sz], [0.05, 0.06, 0.1], {
        size: radius * 1.05,
        height: 0.01,
        alpha,
        unlit: true,
      });
    }
  };

  const resolveMarkerPos = (pos, defaultZOffset = 0) => {
    const rx = Array.isArray(pos) ? Number(pos[0]) || 0 : 0;
    const ry = Array.isArray(pos) ? Number(pos[1]) || 0 : 0;
    const hasExplicitZ =
      Array.isArray(pos) && typeof pos[2] === 'number' && Number.isFinite(pos[2]);
    let rz = hasExplicitZ ? pos[2] : 0;
    if (!hasExplicitZ && cells.length > 0) {
      const topZ = getEffectiveCellTopZ(
        cells,
        heights,
        tiles,
        geometry,
        Math.floor(rx),
        Math.floor(ry)
      );
      rz = topZ <= -1.99 ? 0 : topZ;
    }
    return [rx, ry, rz + defaultZOffset];
  };

  const renderEntityToken = (
    pos,
    color,
    {
      isSel = false,
      isHov = false,
      size = 0.3,
      height = 0.42,
      floatZ = 0.16,
      groundPad = true,
      unlit = false,
      centered = false,
    } = {}
  ) => {
    const basePos = resolveMarkerPos(pos, 0);
    if (groundPad) {
      renderDebugMarker(state, gl, info, [basePos[0], basePos[1], basePos[2] + 0.02], color, {
        size: isSel ? 0.56 : isHov ? 0.5 : 0.42,
        height: 0.03,
        alpha: isSel ? 0.85 : isHov ? 0.7 : 0.45,
        unlit: true,
        centered,
      });
    }
    renderDebugMarker(state, gl, info, [basePos[0], basePos[1], basePos[2] + floatZ], color, {
      size: isSel ? size * 1.2 : isHov ? size * 1.12 : size,
      height: isSel ? height * 1.2 : isHov ? height * 1.12 : height,
      unlit: unlit || isSel || isHov,
      shape: 'diamond',
      centered,
    });
  };

  const getSpriteVisualTop = (entity, spritePreview) => {
    const defScale = Array.isArray(spritePreview?.scale) ? spritePreview.scale : [1, 1, 1];
    const entScale = Array.isArray(entity?.scale)
      ? entity.scale
      : typeof entity?.scale === 'number'
        ? [entity.scale, entity.scale, entity.scale]
        : [1, 1, 1];
    const sz =
      (Number(defScale[2]) || Number(defScale[1]) || 1) *
      (Number(entScale[2]) || Number(entScale[1]) || 1);
    return Math.max(0.4, Math.min(4.0, 1.15 * sz));
  };

  const getModelVisualTop = (obj, mesh) => {
    const norm = Number.isFinite(mesh?.normScale) && mesh.normScale > 0 ? mesh.normScale : 1;
    const scaleArr = Array.isArray(obj?.scale)
      ? obj.scale
      : typeof obj?.scale === 'number'
        ? [obj.scale, obj.scale, obj.scale]
        : [1, 1, 1];
    const b = mesh?.bounds;
    let rawTop = 1.0;
    if (b) {
      if (mesh.modelSpace === 'y-up') {
        rawTop = b.maxY > 0.05 ? b.maxY : Math.max(0.5, b.maxY - b.minY);
        rawTop *= norm * (Number(scaleArr[1]) || 1);
      } else {
        rawTop = b.maxZ > 0.05 ? b.maxZ : Math.max(0.5, b.maxZ - b.minZ);
        rawTop *= norm * (Number(scaleArr[2]) || 1);
      }
    } else {
      rawTop = Math.max(0.6, norm * (Number(scaleArr[2]) || Number(scaleArr[1]) || 1));
    }
    return Math.max(0.45, Math.min(4.5, rawTop));
  };

  sprites.forEach((sprite, idx) => {
    if (!sprite) return;
    const portal = isPortalSprite(sprite);
    const layerKey = portal ? 'portals' : 'sprites';
    const isSel = selectedSprite === idx;
    const isHov =
      !isSel &&
      hoveredEntity &&
      hoveredEntity.index === idx &&
      (hoveredEntity.kind === 'sprite' || hoveredEntity.kind === 'portal');
    if (shadowCfg.castFromSprites !== false) {
      renderGroundShadow(sprite.pos, isSel ? 0.56 : 0.44, isPixelVfxShadow);
    }
    const spritePreview = spritePreviewCache?.get(sprite?.type);
    const renderedSprite =
      spritePreview && typeof renderSpriteMesh === 'function'
        ? renderSpriteMesh(sprite, spritePreview, isSel, isHov)
        : false;
    if (showMarkers(layerKey)) {
      const tokenColor = isSel
        ? [1.0, 0.9, 0.32]
        : isHov
          ? [0.42, 0.92, 1.0]
          : LAYER_MARKER_COLORS[layerKey];
      if (renderedSprite) {
        renderEntityToken(sprite.pos, tokenColor, {
          isSel,
          isHov,
          size: portal ? 0.28 : 0.24,
          height: portal ? 0.38 : 0.32,
          floatZ: getSpriteVisualTop(sprite, spritePreview) + 0.16,
          groundPad: false,
          unlit: true,
        });
      } else {
        renderEntityToken(sprite.pos, tokenColor, {
          isSel,
          isHov,
          size: portal ? 0.34 : 0.3,
          height: portal ? 0.48 : 0.42,
        });
      }
    }
  });

  objects.forEach((obj, idx) => {
    if (!obj) return;
    const isSel = selectedObject === idx;
    const isHov = !isSel && hoveredEntity?.kind === 'object' && hoveredEntity.index === idx;
    if (shadowCfg.castFromObjects !== false) {
      renderGroundShadow(obj.pos, isSel ? 0.62 : 0.52, false);
    }
    const previewMesh = modelMeshCache?.get(obj.type);
    let renderedKind = null;
    let spritePreview = null;
    if (previewMesh && previewMesh.vertexCount > 0 && typeof renderModelMesh === 'function') {
      renderModelMesh(obj, previewMesh, isSel, isHov);
      renderedKind = 'model';
    } else {
      spritePreview = spritePreviewCache?.get(obj?.type);
      if (spritePreview && typeof renderSpriteMesh === 'function') {
        if (renderSpriteMesh(obj, spritePreview, isSel, isHov)) {
          renderedKind = 'sprite';
        }
      }
    }
    if (showMarkers('objects')) {
      const tokenColor = isSel
        ? [1.0, 0.9, 0.32]
        : isHov
          ? [0.42, 0.92, 1.0]
          : LAYER_MARKER_COLORS.objects;
      if (renderedKind === 'model') {
        renderEntityToken(obj.pos, tokenColor, {
          isSel,
          isHov,
          size: 0.26,
          height: 0.34,
          floatZ: getModelVisualTop(obj, previewMesh) + 0.18,
          groundPad: false,
          unlit: true,
        });
      } else if (renderedKind === 'sprite') {
        renderEntityToken(obj.pos, tokenColor, {
          isSel,
          isHov,
          size: 0.24,
          height: 0.32,
          floatZ: getSpriteVisualTop(obj, spritePreview) + 0.16,
          groundPad: false,
          unlit: true,
        });
      } else {
        renderEntityToken(obj.pos, tokenColor, { isSel, isHov, size: 0.32, height: 0.42 });
      }
    }
  });

  if (showMarkers('animatedTiles')) {
    animatedTiles.forEach(tile => {
      if (!tile) return;
      renderEntityToken(tile.pos, LAYER_MARKER_COLORS.animatedTiles, {
        size: 0.24,
        height: 0.3,
        floatZ: 0.14,
        groundPad: true,
        unlit: true,
      });
    });
  }

  if (showMarkers('effects')) {
    (emitters || []).forEach(em => {
      const ep = Array.isArray(em.position)
        ? em.position
        : Array.isArray(em.pos)
          ? em.pos
          : [0, 0, 1];
      const isFractional = !Number.isInteger(ep[0]) || !Number.isInteger(ep[1]);
      renderEntityToken(ep, LAYER_MARKER_COLORS.effects, {
        size: 0.24,
        height: 0.32,
        floatZ: 0,
        groundPad: false,
        unlit: true,
        centered: isFractional,
      });
    });

    (decals || []).forEach(dec => {
      if (!dec || typeof dec !== 'object') return;
      const dp = Array.isArray(dec.pos) ? dec.pos : [0, 0, 0];
      const col = Array.isArray(dec.color) ? dec.color : LAYER_MARKER_COLORS.effects;
      const is255 = col.some(c => typeof c === 'number' && c > 1);
      const rgb = is255 ? [col[0] / 255, col[1] / 255, col[2] / 255] : col;
      renderDebugMarker(state, gl, info, [dp[0] ?? 0, dp[1] ?? 0, (dp[2] ?? 0) + 0.02], rgb, {
        size: Math.max(0.35, Number(dec.size) || 1.0),
        height: 0.025,
        alpha: Math.max(0.25, Math.min(0.85, Number(dec.opacity) || 0.7)),
        unlit: true,
      });
    });

    if (Array.isArray(triggerVolumes) && triggerVolumes.length > 0) {
      triggerVolumes.forEach(vol =>
        renderTriggerVolume(state, gl, info, vol, LAYER_MARKER_COLORS.effects)
      );
    }
    if (Array.isArray(reverbZones) && reverbZones.length > 0) {
      reverbZones.forEach(rz => {
        const r = Math.max(1, Number(rz?.radius) || 4);
        renderTriggerVolume(
          state,
          gl,
          info,
          {
            x: (Number(rz?.x) || 0) - r,
            y: (Number(rz?.y) || 0) - r,
            w: r * 2,
            h: r * 2,
          },
          LAYER_MARKER_COLORS.effects,
          0.24
        );
      });
    }
  }

  if (showMarkers('lights')) {
    lights.forEach((light, idx) => {
      if (!light) return;
      const isSel = selectedLight === idx;
      const isHov = !isSel && hoveredEntity?.kind === 'light' && hoveredEntity.index === idx;
      const lp = Array.isArray(light.pos) ? light.pos : [0, 0, 0];
      const isFractional = !Number.isInteger(lp[0]) || !Number.isInteger(lp[1]);
      const tokenColor = isSel
        ? [1.0, 0.96, 0.45]
        : isHov
          ? [0.42, 0.92, 1.0]
          : light.enabled !== false
            ? LAYER_MARKER_COLORS.lights
            : [0.42, 0.44, 0.48];
      renderEntityToken(lp, tokenColor, {
        isSel,
        isHov,
        size: 0.26,
        height: 0.34,
        floatZ: 0,
        groundPad: false,
        unlit: true,
        centered: isFractional,
      });
    });
  }
}

/**
 * Runtime DebugOverlayRenderer bound to `RenderManager.debugOverlay`.
 * Enables runtime toggling of grid/heatmap shaders and immediate-mode 3D
 * debug boxes, markers, and trigger volumes inside the live game loop.
 */
export default class DebugOverlayRenderer {
  /**
   * @param {import('../render/RenderManager.js').default|null} [renderManager=null]
   */
  constructor(renderManager = null) {
    this.renderManager = renderManager;
    this.options = {
      enabled: false,
      showGrid: false,
      heightHeatmap: false,
      showTriggers: false,
      showLights: false,
    };
    this._queue = [];
    this._state = {
      scratch: {
        positions: new Float32Array(3 * 36),
        normals: new Float32Array(3 * 36),
        uvs: new Float32Array(2 * 36),
        buffers: null,
        gl: null,
        vertexCount: 0,
      },
    };
  }

  /**
   * Update runtime debug overlay options.
   * @param {Partial<typeof this.options>} [opts={}]
   * @returns {typeof this.options}
   */
  configure(opts = {}) {
    if (opts && typeof opts === 'object') {
      Object.assign(this.options, opts);
    }
    return { ...this.options };
  }

  /**
   * Toggle a boolean debug overlay flag.
   * @param {keyof typeof this.options} key
   * @returns {boolean}
   */
  toggle(key) {
    if (Object.prototype.hasOwnProperty.call(this.options, key)) {
      this.options[key] = !this.options[key];
      return Boolean(this.options[key]);
    }
    return false;
  }

  /** @returns {typeof this.options} */
  getOptions() {
    return { ...this.options };
  }

  /**
   * Queue an immediate-mode 3D debug box for the current frame.
   * @param {number[]} center
   * @param {number[]} extents
   * @param {number[]} [color=[0.2, 0.95, 0.55]]
   * @param {number} [alpha=0.35]
   */
  drawBox(center, extents, color = [0.2, 0.95, 0.55], alpha = 0.35) {
    this._queue.push({ kind: 'box', center, extents, color, alpha });
  }

  /**
   * Queue an immediate-mode 3D debug marker for the current frame.
   * @param {number[]} pos
   * @param {number[]} [color=[1.0, 0.85, 0.25]]
   * @param {{ size?: number, height?: number, alpha?: number, unlit?: boolean }} [opts]
   */
  drawMarker(pos, color = [1.0, 0.85, 0.25], opts = {}) {
    this._queue.push({ kind: 'marker', pos, color, opts });
  }

  /**
   * Queue a trigger volume overlay for the current frame.
   * @param {Record<string, any>} vol
   * @param {number[]} [color=[0.96, 0.36, 0.72]]
   * @param {number} [alpha=0.28]
   */
  drawTriggerVolume(vol, color = [0.96, 0.36, 0.72], alpha = 0.28) {
    this._queue.push({ kind: 'trigger', vol, color, alpha });
  }

  /** Clear queued immediate-mode debug primitives. */
  clear() {
    this._queue.length = 0;
  }

  /**
   * Render all queued debug primitives (and optional zone trigger/light gizmos)
   * using `renderManager.shaderProgram`.
   * @param {Record<string, any>|null} [zone=null]
   * @returns {number} Number of debug primitives rendered.
   */
  render(zone = null) {
    const rm = this.renderManager;
    const gl = rm?.engine?.gl;
    const program = rm?.shaderProgram;
    if (!gl || !program) {
      this.clear();
      return 0;
    }

    const hasZoneGizmos =
      this.options.enabled && (this.options.showTriggers || this.options.showLights) && zone;
    if (!this._queue.length && !hasZoneGizmos) return 0;

    if (typeof program.setMatrixUniforms === 'function') {
      program.setMatrixUniforms({ sampler: 0.0, unlit: true, receiveShadow: false });
    } else {
      gl.useProgram(program);
    }

    let drawn = 0;
    for (const item of this._queue) {
      if (item.kind === 'box') {
        renderDebugBox(
          this._state,
          gl,
          program,
          item.center,
          item.extents,
          item.color,
          item.alpha,
          true
        );
        drawn++;
      } else if (item.kind === 'marker') {
        renderDebugMarker(this._state, gl, program, item.pos, item.color, item.opts);
        drawn++;
      } else if (item.kind === 'trigger') {
        renderTriggerVolume(this._state, gl, program, item.vol, item.color, item.alpha);
        drawn++;
      }
    }

    if (hasZoneGizmos) {
      if (this.options.showTriggers && Array.isArray(zone.triggerVolumes)) {
        for (const vol of zone.triggerVolumes) {
          renderTriggerVolume(this._state, gl, program, vol);
          drawn++;
        }
      }
      if (this.options.showLights && Array.isArray(zone.lights)) {
        for (const light of zone.lights) {
          const pos = Array.isArray(light?.pos) ? light.pos : [0, 0, 0];
          renderDebugMarker(
            this._state,
            gl,
            program,
            pos,
            light?.enabled !== false ? [1.0, 0.72, 0.42] : [0.4, 0.4, 0.44],
            { size: 0.35, height: 0.6, unlit: true }
          );
          drawn++;
        }
      }
    }

    this.clear();
    return drawn;
  }

  /** Dispose WebGL buffers owned by this runtime debug overlay renderer. */
  dispose() {
    const gl = this._state.scratch?.gl;
    const bufs = this._state.scratch?.buffers;
    if (gl && bufs) {
      if (bufs.position) gl.deleteBuffer(bufs.position);
      if (bufs.normal) gl.deleteBuffer(bufs.normal);
      if (bufs.uv) gl.deleteBuffer(bufs.uv);
    }
    this._state.scratch.buffers = null;
    this._state.scratch.gl = null;
    this.clear();
  }
}
