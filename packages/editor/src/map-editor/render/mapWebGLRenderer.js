/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Editor WebGL Renderer
 * ---------------------------------------------------------------
 * Pure WebGL rendering, static terrain/skirt mesh caching, marker &
 * 3D model preview rendering, and ray-box cell picking extracted
 * from UnifiedMapEditor.
 */

import {
  createProgram,
  createTextureFromImage,
  defaultVertexShader,
  defaultFragmentShader,
} from '../../shared/webglUtils.js';
import { debug } from '../../shared/debugLogger.js';
import { textureCellUV, inBounds, extractCellTile } from '../model/mapDocument.js';
import { evaluateGLTFAnimation } from '../model/mapModels.js';

import { SKYBOX_PRESETS } from 'pixospritz-core/engine/core/render/SkyboxManager.js';
import {
  normalizeZoneLight,
  lightTypeToCode,
} from 'pixospritz-core/engine/core/render/LightManager.js';

export const IDENTITY_4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export const PREVIEW_MAX_LIGHTS = 16;

export { SKYBOX_PRESETS };

export const BUILT_IN_BEHAVIORS = [
  { id: 'wander', label: 'Wander', defaults: { radius: 3, speed: 1 } },
  { id: 'dialog', label: 'Dialog', defaults: { greeting: 'Hello!' } },
  { id: 'chest', label: 'Chest', defaults: { items: [], locked: false } },
  { id: 'trigger', label: 'Trigger', defaults: { once: true, radius: 1 } },
  { id: 'door', label: 'Door', defaults: { portalId: '' } },
];

export const SCRIPT_HOOKS = ['onInteract', 'onEnter', 'onExit', 'onUpdate'];

const GEO_COLOR_RGB = {
  red: [0.95, 0.28, 0.28],
  blue: [0.25, 0.56, 0.96],
  green: [0.24, 0.84, 0.45],
  yellow: [0.96, 0.82, 0.24],
  purple: [0.74, 0.42, 0.96],
  aqua: [0.22, 0.88, 0.92],
  null: [0.78, 0.78, 0.84],
};

/**
 * Checks whether portal sprite.
 * @param {Sprite} sprite - Sprite.
 * @returns {boolean}
 */
export function isPortalSprite(sprite) {
  return (
    Boolean(sprite) &&
    ((Array.isArray(sprite.zones) && sprite.zones.length > 0) || sprite.type === 'furniture/portal')
  );
}

/**
 * Handles face normal.
 * @param {number} a - A.
 * @param {number} b - B.
 * @param {number} c - C.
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
 * Unit cube (36 verts) used to draw placement markers/hover highlight.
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

const MARKER_CUBE = buildUnitCube();

/**
 * Creates map GL state.
 * @returns {Record<string, any>}
 */
export function createMapGLState() {
  return {
    gl: null,
    program: null,
    programInfo: null,
    texture: null,
    atlasSize: null,
    scratch: {
      positions: new Float32Array(3 * 6 * 6),
      normals: new Float32Array(3 * 6 * 6),
      uvs: new Float32Array(2 * 6 * 6),
      buffers: null,
      gl: null,
      vertexCount: 0,
    },
    staticMesh: {
      key: null,
      gl: null,
      buffers: null,
      vertexCount: 0,
      missingCells: [],
      deps: null,
    },
  };
}

/**
 * Handles dispose map GL state.
 * @param {{ gl?: any, program?: any, texture?: Texture, scratch?: any, [key: string]: any }} state - State.
 */
export function disposeMapGLState(state) {
  if (!state) return;
  const gl = state.gl;
  if (gl) {
    if (state.program) {
      gl.deleteProgram(state.program);
      state.program = null;
    }
    if (state.texture) {
      gl.deleteTexture(state.texture);
      state.texture = null;
    }
    if (state.scratch?.buffers) {
      const b = state.scratch.buffers;
      if (b.position) gl.deleteBuffer(b.position);
      if (b.normal) gl.deleteBuffer(b.normal);
      if (b.uv) gl.deleteBuffer(b.uv);
      state.scratch.buffers = null;
    }
    if (state.staticMesh?.buffers) {
      const sb = state.staticMesh.buffers;
      if (sb.position) gl.deleteBuffer(sb.position);
      if (sb.normal) gl.deleteBuffer(sb.normal);
      if (sb.uv) gl.deleteBuffer(sb.uv);
      state.staticMesh.buffers = null;
    }
  }
  state.gl = null;
  state.programInfo = null;
}

/**
 * Loads map GL atlas texture.
 * @param {{ atlasSize?: number, staticMesh?: any, gl?: any, texture?: Texture }} state - State.
 * @param {*} textureAtlas - Texture atlas.
 * @param {Function} onAtlasLoaded - On atlas loaded.
 * @returns {Function}
 */
export function loadMapGLAtlasTexture(state, textureAtlas, onAtlasLoaded) {
  if (!textureAtlas) return () => {};
  let cancelled = false;
  const img = new Image();
  img.onload = () => {
    if (cancelled) return;
    state.atlasSize = [img.naturalWidth || img.width, img.naturalHeight || img.height];
    state.staticMesh.deps = null;
    if (state.gl) {
      if (state.texture) state.gl.deleteTexture(state.texture);
      state.texture = createTextureFromImage(state.gl, img);
    }
    onAtlasLoaded?.(img);
  };
  img.onerror = () => {
    if (!cancelled) onAtlasLoaded?.(null);
  };
  img.src = textureAtlas;
  return () => {
    cancelled = true;
  };
}

/**
 * Initializes map GL program.
 * @param {{ gl?: any, scratch?: any, staticMesh?: any, texture?: Texture, [key: string]: any }} state - State.
 * @param {WebGLRenderingContext} gl - GL.
 * @param {*} textureAtlas - Texture atlas.
 * @param {Function} onAtlasLoaded - On atlas loaded.
 */
export function initMapGLProgram(state, gl, textureAtlas, onAtlasLoaded) {
  debug('MapEditor3D', ' WebGL initialized');
  const prevGl = state.gl;
  if (prevGl && prevGl !== gl) {
    if (state.scratch?.buffers) state.scratch.buffers = null;
    if (state.staticMesh?.buffers) state.staticMesh.buffers = null;
    state.texture = null;
    state.program = null;
    state.programInfo = null;
  }
  state.gl = gl;
  state.staticMesh.deps = null;

  if (state.program) {
    gl.deleteProgram(state.program);
    state.program = null;
  }
  const program = createProgram(gl, defaultVertexShader, defaultFragmentShader);
  if (program) {
    state.program = program;
    if (textureAtlas && !state.texture) {
      const img = new Image();
      img.onload = () => {
        if (state.gl !== gl) return;
        if (state.texture) gl.deleteTexture(state.texture);
        state.texture = createTextureFromImage(gl, img);
        state.atlasSize = [img.naturalWidth || img.width, img.naturalHeight || img.height];
        state.staticMesh.deps = null;
        onAtlasLoaded?.(img);
      };
      img.src = textureAtlas;
    }
  }
}

/**
 * Gets program info.
 * @param {{ programInfo?: any }} state - State.
 * @param {WebGLRenderingContext} gl - GL.
 * @param {*} program - Program.
 * @returns {Record<string, any>}
 */
function getProgramInfo(state, gl, program) {
  if (state.programInfo && state.programInfo.program === program) {
    return state.programInfo;
  }
  const uLightStructs = [];
  for (let i = 0; i < PREVIEW_MAX_LIGHTS; i++) {
    uLightStructs.push({
      enabled: gl.getUniformLocation(program, `uLights[${i}].enabled`),
      position: gl.getUniformLocation(program, `uLights[${i}].position`),
      color: gl.getUniformLocation(program, `uLights[${i}].color`),
      density: gl.getUniformLocation(program, `uLights[${i}].density`),
      intensity: gl.getUniformLocation(program, `uLights[${i}].intensity`),
      lightType: gl.getUniformLocation(program, `uLights[${i}].lightType`),
      direction: gl.getUniformLocation(program, `uLights[${i}].direction`),
      coneCos: gl.getUniformLocation(program, `uLights[${i}].coneCos`),
    });
  }
  const info = {
    program,
    uModelViewMatrix: gl.getUniformLocation(program, 'uModelViewMatrix'),
    uProjectionMatrix: gl.getUniformLocation(program, 'uProjectionMatrix'),
    uModelMatrix: gl.getUniformLocation(program, 'uModelMatrix'),
    uUseTexture: gl.getUniformLocation(program, 'uUseTexture'),
    uColor: gl.getUniformLocation(program, 'uColor'),
    uAlpha: gl.getUniformLocation(program, 'uAlpha'),
    uUnlit: gl.getUniformLocation(program, 'uUnlit'),
    uShowGrid: gl.getUniformLocation(program, 'uShowGrid'),
    uTexture: gl.getUniformLocation(program, 'uTexture'),
    uIsHovered: gl.getUniformLocation(program, 'uIsHovered'),
    uUseLights: gl.getUniformLocation(program, 'uUseLights'),
    uUseAtmosphere: gl.getUniformLocation(program, 'uUseAtmosphere'),
    uHeightHeatmap: gl.getUniformLocation(program, 'uHeightHeatmap'),
    uSunDir: gl.getUniformLocation(program, 'uSunDir'),
    uSunColor: gl.getUniformLocation(program, 'uSunColor'),
    uSunIntensity: gl.getUniformLocation(program, 'uSunIntensity'),
    uSkyColor: gl.getUniformLocation(program, 'uSkyColor'),
    uGroundColor: gl.getUniformLocation(program, 'uGroundColor'),
    uRimLightStrength: gl.getUniformLocation(program, 'uRimLightStrength'),
    uRimLightColor: gl.getUniformLocation(program, 'uRimLightColor'),
    uFogColor: gl.getUniformLocation(program, 'uFogColor'),
    uFogDensity: gl.getUniformLocation(program, 'uFogDensity'),
    uFogHeightFalloff: gl.getUniformLocation(program, 'uFogHeightFalloff'),
    uCameraPos: gl.getUniformLocation(program, 'uCameraPos'),
    aPosition: gl.getAttribLocation(program, 'aPosition'),
    aTexCoord: gl.getAttribLocation(program, 'aTexCoord'),
    aNormal: gl.getAttribLocation(program, 'aNormal'),
    uLightStructs,
  };
  state.programInfo = info;
  return info;
}

/**
 * Handles ensure buffers.
 * @param {{ scratch?: any }} state - State.
 * @param {WebGLRenderingContext} gl - GL.
 * @returns {*}
 */
function ensureBuffers(state, gl) {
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
 * Handles ensure static buffers.
 * @param {{ staticMesh?: any }} state - State.
 * @param {WebGLRenderingContext} gl - GL.
 * @returns {*}
 */
function ensureStaticBuffers(state, gl) {
  const sm = state.staticMesh;
  if (sm.buffers && sm.gl === gl) return sm.buffers;
  sm.gl = gl;
  sm.buffers = {
    position: gl.createBuffer(),
    normal: gl.createBuffer(),
    uv: gl.createBuffer(),
  };
  return sm.buffers;
}

/**
 * Binds buffer set.
 * @param {WebGLRenderingContext} gl - GL.
 * @param {Object} info - Info.
 * @param {Record<string, WebGLBuffer>} buffers - Buffers.
 */
function bindBufferSet(gl, info, buffers) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
  gl.enableVertexAttribArray(info.aPosition);
  gl.vertexAttribPointer(info.aPosition, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.normal);
  gl.enableVertexAttribArray(info.aNormal);
  gl.vertexAttribPointer(info.aNormal, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.uv);
  gl.enableVertexAttribArray(info.aTexCoord);
  gl.vertexAttribPointer(info.aTexCoord, 2, gl.FLOAT, false, 0, 0);
}

/**
 * Binds triangle buffers.
 * @param {Object} state - State.
 * @param {WebGLRenderingContext} gl - GL.
 * @param {Object} info - Info.
 * @param {*} positions - Positions.
 * @param {number[]} normals - Normals.
 * @param {number[]} uvs - Uvs.
 */
function bindTriangleBuffers(state, gl, info, positions, normals, uvs) {
  const buffers = ensureBuffers(state, gl);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
  gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(info.aPosition);
  gl.vertexAttribPointer(info.aPosition, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.normal);
  gl.bufferData(gl.ARRAY_BUFFER, normals, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(info.aNormal);
  gl.vertexAttribPointer(info.aNormal, 3, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.uv);
  gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(info.aTexCoord);
  gl.vertexAttribPointer(info.aTexCoord, 2, gl.FLOAT, false, 0, 0);
}

/**
 * Handles ensure scratch capacity.
 * @param {{ scratch?: any }} state - State.
 * @param {*} requiredVerts - Required verts.
 */
function ensureScratchCapacity(state, requiredVerts) {
  const scratch = state.scratch;
  const currentCap = scratch.positions.length / 3;
  if (requiredVerts <= currentCap) return;
  let nextCap = Math.max(currentCap || 36, 256);
  while (nextCap < requiredVerts) nextCap *= 2;
  const nextPositions = new Float32Array(nextCap * 3);
  const nextNormals = new Float32Array(nextCap * 3);
  const nextUvs = new Float32Array(nextCap * 2);
  const used = scratch.vertexCount || 0;
  if (used > 0) {
    nextPositions.set(scratch.positions.subarray(0, used * 3));
    nextNormals.set(scratch.normals.subarray(0, used * 3));
    nextUvs.set(scratch.uvs.subarray(0, used * 2));
  }
  scratch.positions = nextPositions;
  scratch.normals = nextNormals;
  scratch.uvs = nextUvs;
}

/**
 * Gets geometry max z.
 * @param {*} geometry - Geometry.
 * @param {string} geomName - Geom name.
 * @returns {number}
 */
export function getGeometryMaxZ(geometry, geomName) {
  const geom = geometry?.[geomName];
  if (!geom || !Array.isArray(geom.vertices) || geom.vertices.length === 0) return 0;
  let maxZ = -Infinity;
  for (let t = 0; t < geom.vertices.length; t++) {
    const tri = geom.vertices[t];
    for (let j = 0; j < 3; j++) {
      const vz = Number(tri[j]?.[2]) || 0;
      if (vz > maxZ) maxZ = vz;
    }
  }
  return Number.isFinite(maxZ) ? maxZ : 0;
}

/**
 * Gets effective cell top z.
 * @param {*} cells - Cells.
 * @param {*} heights - Heights.
 * @param {Array} tiles - Tiles.
 * @param {*} geometry - Geometry.
 * @param {number} cx - Cx.
 * @param {number} cy - Cy.
 * @returns {number}
 */
export function getEffectiveCellTopZ(cells, heights, tiles, geometry, cx, cy) {
  if (cy < 0 || cy >= cells.length || cx < 0 || cx >= (cells[cy]?.length || 0)) return -2.0;
  const { tileType, inlineHeight } = extractCellTile(cells[cy]?.[cx]);
  if (!tileType || tileType === 'EMPTY') return -2.0;
  const rawH = heights[cy]?.[cx];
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

/**
 * Handles lookup tileset tex key.
 * @param {*} texMap - Tex map.
 * @param {string} key - Key.
 * @returns {null}
 */
function lookupTilesetTexKey(texMap, key) {
  if (!texMap || !key) return null;
  if (Object.prototype.hasOwnProperty.call(texMap, key)) return key;
  const lower = String(key).toLowerCase();
  for (const k of Object.keys(texMap)) {
    if (k.toLowerCase() === lower) return k;
  }
  return null;
}

/**
 * Resolves side UV.
 * @param {Record<string, any>} tileset - Tileset.
 * @param {number} atlasSize - Atlas size.
 * @param {string} tileType - Tile type.
 * @param {string} fallbackTexName - Fallback tex name.
 * @returns {null}
 */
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
    const uv = textureCellUV(tileset, matchedKey, {
      imageSize: atlasSize,
      inset: true,
    });
    if (uv) return uv;
  }
  return null;
}

/**
 * Handles subtract covered intervals.
 * @param {*} zBottom - Z bottom.
 * @param {number} zTop - Z top.
 * @param {*} ranges - Ranges.
 * @returns {Array<any>}
 */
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
    if (a > cursor + 0.001) {
      out.push([cursor, Math.min(a, zTop)]);
    }
    if (b > cursor) cursor = b;
    if (cursor >= zTop - 0.001) break;
  }
  if (cursor < zTop - 0.001) {
    out.push([cursor, zTop]);
  }
  return out;
}

/**
 * Emits skirt side.
 * @param {{ scratch?: any }} state - State.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {*} zTop - Z top.
 * @param {*} zBottom - Z bottom.
 * @param {*} side - Side.
 * @param {*} uv - UV.
 * @param {*} [coveredRanges] - Covered ranges.
 */
function emitSkirtSide(state, x, y, zTop, zBottom, side, uv, coveredRanges = null) {
  if (!uv) return;
  const segments = subtractCoveredIntervals(zBottom, zTop, coveredRanges);
  if (segments.length === 0) return;

  const scratch = state.scratch;
  const normal =
    side === 'S' ? [0, -1, 0] : side === 'N' ? [0, 1, 0] : side === 'W' ? [-1, 0, 0] : [1, 0, 0];
  const u0 = uv.u0;
  const v0 = uv.v0;
  const u1 = uv.u1;
  const v1 = uv.v1;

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
      }
    }
  }
}

/**
 * Emits tile.
 * @param {{ scratch?: any, atlasSize?: number }} state - State.
 * @param {Object} scene - Scene.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {string} tileType - Tile type.
 * @param {number} cellHeight - Cell height.
 */
function emitTile(state, scene, x, y, tileType, cellHeight) {
  const { cells, heights, tiles, geometry, tileset } = scene;
  const tileData = tiles?.[tileType];
  if (!tileData || !Array.isArray(tileData)) return;
  const scratch = state.scratch;
  let lastTexName = null;
  const baseLayerZ = Number(tileData[2]) || 0;
  const deltaZ = cellHeight !== 0 ? cellHeight - baseLayerZ : 0;
  const coveredWalls = { S: [], N: [], W: [], E: [] };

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
        scratch.positions[vi * 3] = tri[j][0] + x;
        scratch.positions[vi * 3 + 1] = tri[j][1] + y;
        scratch.positions[vi * 3 + 2] = tri[j][2] + heightOffset;
        scratch.normals[vi * 3] = nx;
        scratch.normals[vi * 3 + 1] = ny;
        scratch.normals[vi * 3 + 2] = nz;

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

  const zTop = getEffectiveCellTopZ(cells, heights, tiles, geometry, x, y);
  const sideUV = resolveSideUV(tileset, state.atlasSize, tileType, lastTexName);
  const zS = getEffectiveCellTopZ(cells, heights, tiles, geometry, x, y - 1);
  const zN = getEffectiveCellTopZ(cells, heights, tiles, geometry, x, y + 1);
  const zW = getEffectiveCellTopZ(cells, heights, tiles, geometry, x - 1, y);
  const zE = getEffectiveCellTopZ(cells, heights, tiles, geometry, x + 1, y);
  if (zTop > zS) emitSkirtSide(state, x, y, zTop, zS, 'S', sideUV, coveredWalls.S);
  if (zTop > zN) emitSkirtSide(state, x, y, zTop, zN, 'N', sideUV, coveredWalls.N);
  if (zTop > zW) emitSkirtSide(state, x, y, zTop, zW, 'W', sideUV, coveredWalls.W);
  if (zTop > zE) emitSkirtSide(state, x, y, zTop, zE, 'E', sideUV, coveredWalls.E);
}

/**
 * Emit a textured axis-aligned box into the WebGL static terrain scratch buffer.
 * @param {{ scratch?: any }} state - State.
 * @param {number} x0 - X0.
 * @param {number} y0 - Y0.
 * @param {number} z0 - Z0.
 * @param {number} x1 - X1.
 * @param {number} y1 - Y1.
 * @param {number} z1 - Z1.
 * @param {*} uv - UV.
 */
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
    }
  }
}

/**
 * Resolves structure UV.
 * @param {Record<string, any>} tileset - Tileset.
 * @param {number} atlasSize - Atlas size.
 * @param {Array} tiles - Tiles.
 * @param {*} preferredTile - Preferred tile.
 * @param {*} fallbackTile - Fallback tile.
 * @returns {{ u0: number, v0: number, u1: number, v1: number }}
 */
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
 * attributes directly into the WebGL static terrain mesh so the editor viewport
 * matches the runtime engine.
 * @param {{ scratch?: any, atlasSize?: number }} state - State.
 * @param {Object} scene - Scene.
 * @param {number} x - X.
 * @param {number} y - Y.
 * @param {number} groundZ - Ground z.
 * @param {*} attr - Attr.
 * @param {string} [cellTileType] - Cell tile type.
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
 * Renders marker.
 * @param {{ scratch?: any }} state - State.
 * @param {WebGLRenderingContext} gl - GL.
 * @param {Object} info - Info.
 * @param {*} pos - Pos.
 * @param {string} color - Color.
 * @param {*} sizeOpts - Size opts.
 */
function renderMarker(state, gl, info, pos, color, sizeOpts) {
  const [x = 0, y = 0, z = 0] = Array.isArray(pos) ? pos : [];
  const size = sizeOpts?.size ?? 0.3;
  const height = sizeOpts?.height ?? 0.6;
  const scratch = state.scratch;
  const vCount = MARKER_CUBE.positions.length / 3;
  for (let i = 0; i < vCount; i++) {
    scratch.positions[i * 3] = MARKER_CUBE.positions[i * 3] * size + x + 0.5;
    scratch.positions[i * 3 + 1] = MARKER_CUBE.positions[i * 3 + 1] * size + y + 0.5;
    scratch.positions[i * 3 + 2] = MARKER_CUBE.positions[i * 3 + 2] * height + z + height / 2;
    scratch.normals[i * 3] = MARKER_CUBE.normals[i * 3];
    scratch.normals[i * 3 + 1] = MARKER_CUBE.normals[i * 3 + 1];
    scratch.normals[i * 3 + 2] = MARKER_CUBE.normals[i * 3 + 2];
    scratch.uvs[i * 2] = 0;
    scratch.uvs[i * 2 + 1] = 0;
  }
  gl.uniform1i(info.uUseTexture, 0);
  gl.uniform3f(info.uColor, color[0], color[1], color[2]);
  bindTriangleBuffers(
    state,
    gl,
    info,
    scratch.positions.subarray(0, vCount * 3),
    scratch.normals.subarray(0, vCount * 3),
    scratch.uvs.subarray(0, vCount * 2)
  );
  gl.drawArrays(gl.TRIANGLES, 0, vCount);
}

/**
 * Renders model preview mesh.
 * @param {{ scratch?: any }} state - State.
 * @param {WebGLRenderingContext} gl - GL.
 * @param {Object} info - Info.
 * @param {{ pos?: { x: number, y: number, z?: number }, scale?: number, rotation?: any, facing?: any, [key: string]: any }} obj - OBJ.
 * @param {ObjMeshBuilder} mesh - Mesh.
 * @param {boolean} isSelected - Is selected.
 */
function renderModelPreviewMesh(state, gl, info, obj, mesh, isSelected) {
  const [x = 0, y = 0, z = 0] = Array.isArray(obj.pos) ? obj.pos : [];
  const vCount = mesh.vertexCount;
  if (!vCount) return;
  ensureScratchCapacity(state, vCount);
  const scratch = state.scratch;

  const scaleArr = Array.isArray(obj.scale)
    ? obj.scale
    : typeof obj.scale === 'number'
      ? [obj.scale, obj.scale, obj.scale]
      : [1, 1, 1];
  let sx = scaleArr[0] ?? 1;
  let sy = scaleArr[1] ?? 1;
  let sz = scaleArr[2] ?? 1;

  const rotDeg = Array.isArray(obj.rotation) ? obj.rotation : [0, 0, 0];
  const facingYaw =
    obj.facing === 'Up'
      ? Math.PI
      : obj.facing === 'Left'
        ? -Math.PI / 2
        : obj.facing === 'Right'
          ? Math.PI / 2
          : 0;
  const rx = ((rotDeg[0] ?? 0) * Math.PI) / 180;
  const ry = ((rotDeg[1] ?? 0) * Math.PI) / 180;
  let rz = ((rotDeg[2] ?? 0) * Math.PI) / 180 + facingYaw;

  let animTx = 0;
  let animTy = 0;
  let animTz = 0;
  if (mesh.animations?.length > 0 && (obj.animation || obj.animationAutoplay !== false)) {
    const speed = typeof obj.animationSpeed === 'number' ? obj.animationSpeed : 1;
    const timeSec =
      ((typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000) * speed;
    const pose = evaluateGLTFAnimation(
      mesh.animations,
      mesh.nodes,
      obj.animation || 0,
      timeSec,
      obj.animationLoop !== false
    );
    const firstPose =
      pose instanceof Map ? pose.values().next().value : pose ? Object.values(pose)[0] : null;
    if (firstPose) {
      if (firstPose.translation) {
        animTx = firstPose.translation[0] || 0;
        animTy = -(firstPose.translation[2] || 0);
        animTz = firstPose.translation[1] || 0;
      }
      if (firstPose.scale) {
        sx *= firstPose.scale[0] ?? 1;
        sy *= firstPose.scale[2] ?? 1;
        sz *= firstPose.scale[1] ?? 1;
      }
      if (firstPose.rotation) {
        const [, qy, , qw] = firstPose.rotation;
        rz += 2 * Math.atan2(qy || 0, qw ?? 1);
      }
    }
  }

  const cx = Math.cos(rx),
    sxR = Math.sin(rx);
  const cy = Math.cos(ry),
    syR = Math.sin(ry);
  const cz = Math.cos(rz),
    szR = Math.sin(rz);

  for (let i = 0; i < vCount; i++) {
    const px = mesh.positions[i * 3] * sx;
    const py = mesh.positions[i * 3 + 1] * sy;
    const pz = mesh.positions[i * 3 + 2] * sz;

    const y1 = py * cx - pz * sxR;
    const z1 = py * sxR + pz * cx;
    const x2 = px * cy + z1 * syR;
    const z2 = -px * syR + z1 * cy;
    const x3 = x2 * cz - y1 * szR;
    const y3 = x2 * szR + y1 * cz;

    scratch.positions[i * 3] = x3 + x + 0.5 + animTx;
    scratch.positions[i * 3 + 1] = y3 + y + 0.5 + animTy;
    scratch.positions[i * 3 + 2] = z2 + z + animTz;

    const nx = mesh.normals[i * 3];
    const ny = mesh.normals[i * 3 + 1];
    const nz = mesh.normals[i * 3 + 2];
    scratch.normals[i * 3] = nx * cz - ny * szR;
    scratch.normals[i * 3 + 1] = nx * szR + ny * cz;
    scratch.normals[i * 3 + 2] = nz;
    scratch.uvs[i * 2] = 0;
    scratch.uvs[i * 2 + 1] = 0;
  }

  const color = isSelected
    ? [1.0, 0.9, 0.35]
    : mesh.baseColor
      ? [mesh.baseColor[0] ?? 0.55, mesh.baseColor[1] ?? 0.78, mesh.baseColor[2] ?? 1.0]
      : [0.42, 0.66, 1.0];
  gl.uniform1i(info.uUseTexture, 0);
  gl.uniform3f(info.uColor, color[0], color[1], color[2]);
  bindTriangleBuffers(
    state,
    gl,
    info,
    scratch.positions.subarray(0, vCount * 3),
    scratch.normals.subarray(0, vCount * 3),
    scratch.uvs.subarray(0, vCount * 2)
  );
  gl.drawArrays(gl.TRIANGLES, 0, vCount);
}

/**
 * Renders map GL frame.
 * @param {{ program?: any, texture?: Texture, staticMesh?: any, atlasSize?: number, scratch?: any }} state - State.
 * @param {WebGLRenderingContext} gl - GL.
 * @param {Float32Array|number[]} projectionMatrix - Projection matrix.
 * @param {Float32Array|number[]} viewMatrix - View matrix.
 * @param {*} _camera - Camera.
 * @param {boolean} showGridFlag - Show grid flag.
 * @param {*} cameraPos - Camera pos.
 * @param {Object} scene - Scene.
 */
export function renderMapGLFrame(
  state,
  gl,
  projectionMatrix,
  viewMatrix,
  _camera,
  showGridFlag,
  cameraPos,
  scene
) {
  const {
    cells,
    heights,
    attributes,
    selectedCell,
    hoveredCell,
    selectedSprite,
    selectedObject,
    selectedLight,
    tiles,
    geometry,
    tileset,
    sprites,
    objects,
    animatedTiles,
    lights,
    lightsEnabled,
    heightHeatmap,
    atmosphere,
    emitters,
    triggerVolumes,
    modelMeshCache,
  } = scene;

  if (!state.program || !cells.length) return;

  const program = state.program;
  gl.useProgram(program);
  const info = getProgramInfo(state, gl, program);

  gl.uniformMatrix4fv(info.uProjectionMatrix, false, projectionMatrix);
  gl.uniform1i(info.uShowGrid, showGridFlag ? 1 : 0);
  gl.uniformMatrix4fv(info.uModelViewMatrix, false, viewMatrix);
  gl.uniformMatrix4fv(info.uModelMatrix, false, IDENTITY_4);
  gl.uniform1i(info.uUseLights, lightsEnabled ? 1 : 0);
  if (info.uAlpha) gl.uniform1f(info.uAlpha, 1.0);
  if (info.uUnlit) gl.uniform1i(info.uUnlit, 0);
  if (info.uHeightHeatmap) gl.uniform1i(info.uHeightHeatmap, heightHeatmap ? 1 : 0);
  if (cameraPos) gl.uniform3f(info.uCameraPos, cameraPos[0], cameraPos[1], cameraPos[2]);

  const hasAtmo = Boolean(atmosphere && typeof atmosphere === 'object');
  if (info.uUseAtmosphere) gl.uniform1i(info.uUseAtmosphere, hasAtmo ? 1 : 0);
  if (hasAtmo) {
    const sd = Array.isArray(atmosphere.sunDirection)
      ? atmosphere.sunDirection
      : [0.45, -0.55, 0.7];
    const sc = Array.isArray(atmosphere.sunColor) ? atmosphere.sunColor : [1, 0.96, 0.86];
    const fc = Array.isArray(atmosphere.fogColor) ? atmosphere.fogColor : [0.12, 0.16, 0.22];
    const skyC = Array.isArray(atmosphere.skyAmbient)
      ? atmosphere.skyAmbient
      : Array.isArray(atmosphere.skyColor)
        ? atmosphere.skyColor
        : [0.56, 0.62, 0.72];
    const groundC = Array.isArray(atmosphere.groundAmbient)
      ? atmosphere.groundAmbient
      : Array.isArray(atmosphere.groundColor)
        ? atmosphere.groundColor
        : [0.36, 0.34, 0.4];
    const rimC = Array.isArray(atmosphere.rimLightColor)
      ? atmosphere.rimLightColor
      : [0.9, 0.94, 1.0];
    if (info.uSunDir) gl.uniform3f(info.uSunDir, sd[0] ?? 0.45, sd[1] ?? -0.55, sd[2] ?? 0.7);
    if (info.uSunColor) gl.uniform3f(info.uSunColor, sc[0] ?? 1, sc[1] ?? 0.96, sc[2] ?? 0.86);
    if (info.uSunIntensity)
      gl.uniform1f(
        info.uSunIntensity,
        typeof atmosphere.sunIntensity === 'number' ? atmosphere.sunIntensity : 1.0
      );
    if (info.uSkyColor)
      gl.uniform3f(info.uSkyColor, skyC[0] ?? 0.56, skyC[1] ?? 0.62, skyC[2] ?? 0.72);
    if (info.uGroundColor)
      gl.uniform3f(info.uGroundColor, groundC[0] ?? 0.36, groundC[1] ?? 0.34, groundC[2] ?? 0.4);
    if (info.uRimLightStrength)
      gl.uniform1f(
        info.uRimLightStrength,
        typeof atmosphere.rimLightStrength === 'number' ? atmosphere.rimLightStrength : 0.24
      );
    if (info.uRimLightColor)
      gl.uniform3f(info.uRimLightColor, rimC[0] ?? 0.9, rimC[1] ?? 0.94, rimC[2] ?? 1.0);
    if (info.uFogColor) gl.uniform3f(info.uFogColor, fc[0] ?? 0.12, fc[1] ?? 0.16, fc[2] ?? 0.22);
    if (info.uFogDensity)
      gl.uniform1f(
        info.uFogDensity,
        typeof atmosphere.fogDensity === 'number' ? atmosphere.fogDensity : 0
      );
    if (info.uFogHeightFalloff)
      gl.uniform1f(
        info.uFogHeightFalloff,
        typeof atmosphere.fogHeightFalloff === 'number' ? atmosphere.fogHeightFalloff : 0.25
      );
  }

  for (let i = 0; i < PREVIEW_MAX_LIGHTS; i++) {
    const light = lights[i];
    const loc = info.uLightStructs[i];
    if (light) {
      const nl = normalizeZoneLight(light);
      const pos = Array.isArray(nl.pos)
        ? nl.pos
        : Array.isArray(nl.direction)
          ? nl.direction
          : [0, 0, 0];
      const dir = Array.isArray(nl.direction) ? nl.direction : [0, 0, -1];
      gl.uniform1f(loc.enabled, nl.enabled !== false ? 1 : 0);
      gl.uniform3f(loc.position, pos[0] ?? 0, pos[1] ?? 0, pos[2] ?? 0);
      gl.uniform3f(loc.color, nl.color[0] ?? 1, nl.color[1] ?? 1, nl.color[2] ?? 1);
      const intensity = typeof nl.density === 'number' ? nl.density : 1;
      gl.uniform1f(loc.density, intensity);
      if (loc.intensity) gl.uniform1f(loc.intensity, intensity);
      if (loc.lightType) gl.uniform1f(loc.lightType, lightTypeToCode(nl.type));
      if (loc.direction) gl.uniform3f(loc.direction, dir[0] ?? 0, dir[1] ?? 0, dir[2] ?? -1);
      if (loc.coneCos) {
        const clampedDeg = Math.max(1, Math.min(89, Number(nl.angle) || 45));
        gl.uniform1f(loc.coneCos, Math.cos((clampedDeg * Math.PI) / 180));
      }
    } else {
      gl.uniform1f(loc.enabled, 0);
    }
  }

  const hasTexture = !!state.texture;
  if (hasTexture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.texture);
    gl.uniform1i(info.uTexture, 0);
  }
  gl.uniform1i(info.uUseTexture, hasTexture ? 1 : 0);
  if (!hasTexture) gl.uniform3f(info.uColor, 0.5, 0.5, 0.5);

  // 1) Static terrain & cliff-skirt geometry (rebuilt only when map/tileset inputs change)
  const sm = state.staticMesh;
  const atlasW = state.atlasSize?.[0] || 0;
  const atlasH = state.atlasSize?.[1] || 0;
  const deps = sm.deps;
  const needsRebuild =
    !deps ||
    sm.gl !== gl ||
    deps.cells !== cells ||
    deps.heights !== heights ||
    deps.attributes !== attributes ||
    deps.tiles !== tiles ||
    deps.geometry !== geometry ||
    deps.tileset !== tileset ||
    deps.atlasW !== atlasW ||
    deps.atlasH !== atlasH;

  if (needsRebuild) {
    const scratch = state.scratch;
    const maxVerts = Math.max(36, cells.length * (cells[0]?.length || 0) * 3 * 4);
    if (scratch.positions.length < maxVerts * 3) {
      scratch.positions = new Float32Array(maxVerts * 3);
      scratch.normals = new Float32Array(maxVerts * 3);
      scratch.uvs = new Float32Array(maxVerts * 2);
    }
    scratch.vertexCount = 0;

    const missingCells = [];
    for (let y = 0; y < cells.length; y++) {
      for (let x = 0; x < cells[y].length; x++) {
        const { tileType, inlineHeight } = extractCellTile(cells[y][x]);
        const rawH = heights[y]?.[x];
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

    const vertexCount = scratch.vertexCount;
    sm.vertexCount = vertexCount;
    sm.missingCells = missingCells;
    sm.deps = { cells, heights, attributes, tiles, geometry, tileset, atlasW, atlasH };
    const sBufs = ensureStaticBuffers(state, gl);
    if (vertexCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, sBufs.position);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        scratch.positions.subarray(0, vertexCount * 3),
        gl.STATIC_DRAW
      );
      gl.bindBuffer(gl.ARRAY_BUFFER, sBufs.normal);
      gl.bufferData(gl.ARRAY_BUFFER, scratch.normals.subarray(0, vertexCount * 3), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, sBufs.uv);
      gl.bufferData(gl.ARRAY_BUFFER, scratch.uvs.subarray(0, vertexCount * 2), gl.STATIC_DRAW);
    }
  }

  if (sm.vertexCount > 0 && sm.buffers) {
    bindBufferSet(gl, info, sm.buffers);
    gl.uniform1i(info.uIsHovered, 0);
    gl.uniform1i(info.uUseTexture, hasTexture ? 1 : 0);
    if (hasTexture) gl.uniform3f(info.uColor, 1, 1, 1);
    else gl.uniform3f(info.uColor, 0.62, 0.62, 0.66);
    gl.drawArrays(gl.TRIANGLES, 0, sm.vertexCount);
  }

  for (const [mx, my, mz] of sm.missingCells) {
    renderMarker(state, gl, info, [mx, my, mz + 0.04], [0.95, 0.25, 0.25], {
      size: 0.72,
      height: 0.14,
    });
  }

  // 2) Hovered cell outline
  gl.uniform1i(info.uIsHovered, 0);
  if (hoveredCell && inBounds(cells, hoveredCell.x, hoveredCell.y)) {
    const hz = Math.max(
      0,
      getEffectiveCellTopZ(cells, heights, tiles, geometry, hoveredCell.x, hoveredCell.y)
    );
    renderMarker(state, gl, info, [hoveredCell.x, hoveredCell.y, hz + 0.025], [0.31, 0.76, 0.97], {
      size: 0.98,
      height: 0.05,
    });
  }

  // 3) Selected cell halo
  if (selectedCell && inBounds(cells, selectedCell.x, selectedCell.y)) {
    const sz = Math.max(
      0,
      getEffectiveCellTopZ(cells, heights, tiles, geometry, selectedCell.x, selectedCell.y)
    );
    renderMarker(state, gl, info, [selectedCell.x, selectedCell.y, sz + 0.04], [1.0, 0.85, 0.25], {
      size: 0.94,
      height: 0.08,
    });
  }

  // 3b) Cell attribute overlays
  for (let ay = 0; ay < attributes.length; ay++) {
    const row = attributes[ay];
    if (!Array.isArray(row)) continue;
    for (let ax = 0; ax < row.length; ax++) {
      const attr = row[ax];
      if (!attr) continue;
      const az = Math.max(0, getEffectiveCellTopZ(cells, heights, tiles, geometry, ax, ay));
      if (attr.geoColor && GEO_COLOR_RGB[attr.geoColor]) {
        renderMarker(state, gl, info, [ax, ay, az + 0.015], GEO_COLOR_RGB[attr.geoColor], {
          size: 0.86,
          height: 0.02,
        });
      }
      if (attr.walkable === false) {
        renderMarker(state, gl, info, [ax, ay, az + 0.032], [0.92, 0.22, 0.22], {
          size: 0.42,
          height: 0.035,
        });
      }
      if (attr.basePanel) {
        renderMarker(state, gl, info, [ax, ay, az + 0.05], [0.22, 0.88, 0.98], {
          size: 0.62,
          height: 0.045,
        });
      }
      if (
        attr.invisible &&
        (attr.elevationType === 'overpass' || attr.elevationType === 'bridge') &&
        typeof attr.upperZ === 'number'
      ) {
        renderMarker(state, gl, info, [ax, ay, attr.upperZ], [0.32, 0.88, 0.95], {
          size: 0.9,
          height: 0.03,
        });
      }
    }
  }

  // 4) Placement markers & live shadow preview decals
  const shadowCfg =
    typeof atmosphere?.shadows === 'boolean'
      ? { enabled: atmosphere.shadows }
      : atmosphere?.shadows && typeof atmosphere.shadows === 'object'
        ? atmosphere.shadows
        : { enabled: true };
  const shadowsOn = shadowCfg.enabled !== false;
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
    const sx = (pos[0] ?? 0) + castOx;
    const sy = (pos[1] ?? 0) + castOy;
    const sz = (pos[2] ?? 0) + 0.012;
    if (info.uUnlit) gl.uniform1i(info.uUnlit, 1);
    if (info.uAlpha) gl.uniform1f(info.uAlpha, shadowStrength * (isPixelStyle ? 0.85 : 0.72));
    if (isPixelStyle) {
      // Crisp stepped pixel-art cross/diamond footprint preview
      renderMarker(state, gl, info, [sx, sy, sz], [0.06, 0.06, 0.1], {
        size: radius * 1.15,
        height: 0.01,
      });
      renderMarker(state, gl, info, [sx, sy, sz + 0.002], [0.03, 0.03, 0.06], {
        size: radius * 0.78,
        height: 0.01,
      });
    } else {
      renderMarker(state, gl, info, [sx, sy, sz], [0.05, 0.06, 0.1], {
        size: radius * 1.05,
        height: 0.01,
      });
    }
    if (info.uUnlit) gl.uniform1i(info.uUnlit, 0);
    if (info.uAlpha) gl.uniform1f(info.uAlpha, 1.0);
  };

  gl.uniform1i(info.uUseLights, lightsEnabled ? 1 : 0);

  sprites.forEach((sprite, idx) => {
    const portal = isPortalSprite(sprite);
    const isSel = selectedSprite === idx;
    if (shadowCfg.castFromSprites !== false) {
      renderGroundShadow(sprite.pos, isSel ? 0.56 : 0.44, isPixelVfxShadow);
    }
    renderMarker(
      state,
      gl,
      info,
      sprite.pos,
      isSel ? [1.0, 0.9, 0.35] : portal ? [0.75, 0.52, 0.99] : [0.37, 0.83, 0.55],
      isSel ? { size: 0.48, height: 0.9 } : portal ? { size: 0.42, height: 0.8 } : undefined
    );
  });
  objects.forEach((obj, idx) => {
    const isSel = selectedObject === idx;
    if (shadowCfg.castFromObjects !== false) {
      renderGroundShadow(obj.pos, isSel ? 0.62 : 0.52, false);
    }
    const previewMesh = modelMeshCache?.get(obj.type);
    if (previewMesh && previewMesh.vertexCount > 0) {
      renderModelPreviewMesh(state, gl, info, obj, previewMesh, isSel);
    } else {
      renderMarker(
        state,
        gl,
        info,
        obj.pos,
        isSel ? [1.0, 0.9, 0.35] : [0.42, 0.66, 1.0],
        isSel ? { size: 0.48, height: 0.9 } : undefined
      );
    }
  });
  animatedTiles.forEach(tile => renderMarker(state, gl, info, tile.pos, [0.91, 0.78, 0.35]));
  (emitters || []).forEach(em => {
    const ep = Array.isArray(em.position)
      ? em.position
      : Array.isArray(em.pos)
        ? em.pos
        : [0, 0, 1];
    renderMarker(state, gl, info, ep, [0.28, 0.92, 0.84], { size: 0.34, height: 0.45 });
  });
  if (Array.isArray(triggerVolumes) && triggerVolumes.length > 0) {
    if (info.uUnlit) gl.uniform1i(info.uUnlit, 1);
    if (info.uAlpha) gl.uniform1f(info.uAlpha, 0.28);
    const scratch = state.scratch;
    const vCount = MARKER_CUBE.positions.length / 3;
    triggerVolumes.forEach(vol => {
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
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const cz = (minZ + maxZ) / 2;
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
      gl.uniform1i(info.uUseTexture, 0);
      gl.uniform3f(info.uColor, 0.96, 0.36, 0.72);
      bindTriangleBuffers(
        state,
        gl,
        info,
        scratch.positions.subarray(0, vCount * 3),
        scratch.normals.subarray(0, vCount * 3),
        scratch.uvs.subarray(0, vCount * 2)
      );
      gl.drawArrays(gl.TRIANGLES, 0, vCount);
    });
    if (info.uUnlit) gl.uniform1i(info.uUnlit, 0);
    if (info.uAlpha) gl.uniform1f(info.uAlpha, 1.0);
  }
  lights.forEach((light, idx) =>
    renderMarker(
      state,
      gl,
      info,
      Array.isArray(light.pos) ? light.pos : [0, 0, 0],
      selectedLight === idx
        ? [1.0, 0.95, 0.45]
        : light.enabled !== false
          ? [1.0, 0.72, 0.42]
          : [0.4, 0.4, 0.44],
      selectedLight === idx ? { size: 0.46, height: 0.85 } : undefined
    )
  );
}

/**
 * Handles screen to cell.
 * @param {number} screenX - Screen x.
 * @param {number} screenY - Screen y.
 * @param {Camera} camera - Camera.
 * @param {HTMLCanvasElement} canvas - Canvas.
 * @param {Object} scene - Scene.
 * @returns {Object|null}
 */
export function screenToCell(screenX, screenY, camera, canvas, scene) {
  const { cells, heights, tiles, geometry, viewMode } = scene;
  if (!cells || cells.length === 0 || !canvas) return null;

  const rect = canvas.getBoundingClientRect
    ? canvas.getBoundingClientRect()
    : { width: canvas.width, height: canvas.height };
  const cssWidth = rect.width || canvas.width;
  const cssHeight = rect.height || canvas.height;
  if (!cssWidth || !cssHeight) return null;

  const normX = (screenX / cssWidth) * 2 - 1;
  const normY = 1 - (screenY / cssHeight) * 2;
  const aspect = cssWidth / cssHeight;

  if (viewMode === '2D') {
    const halfH = camera.distance * 0.5;
    const hitX = camera.centerX + normX * halfH * aspect;
    const hitY = camera.centerY - normY * halfH;
    const cellX = Math.floor(hitX);
    const cellY = Math.floor(hitY);
    if (cellX >= 0 && cellX < cells[0].length && cellY >= 0 && cellY < cells.length) {
      return { x: cellX, y: cellY };
    }
    return null;
  }

  const camX = camera.centerX + camera.distance * Math.cos(camera.angleX) * Math.cos(camera.angleY);
  const camY = camera.centerY + camera.distance * Math.cos(camera.angleX) * Math.sin(camera.angleY);
  const camZ = camera.centerZ + camera.distance * Math.sin(camera.angleX);

  const viewDirX = camera.centerX - camX;
  const viewDirY = camera.centerY - camY;
  const viewDirZ = camera.centerZ - camZ;
  const viewLen = Math.sqrt(viewDirX ** 2 + viewDirY ** 2 + viewDirZ ** 2) || 1;
  const fX = viewDirX / viewLen;
  const fY = viewDirY / viewLen;
  const fZ = viewDirZ / viewLen;

  let rightX = fY;
  let rightY = -fX;
  let rightZ = 0;
  const rightLen = Math.hypot(rightX, rightY, rightZ) || 1;
  rightX /= rightLen;
  rightY /= rightLen;
  rightZ /= rightLen;

  const upX = rightY * fZ - rightZ * fY;
  const upY = rightZ * fX - rightX * fZ;
  const upZ = rightX * fY - rightY * fX;

  const fov = Math.PI / 4;
  const tanFov = Math.tan(fov / 2);
  const rayDirX = fX + rightX * normX * tanFov * aspect + upX * normY * tanFov;
  const rayDirY = fY + rightY * normX * tanFov * aspect + upY * normY * tanFov;
  const rayDirZ = fZ + rightZ * normX * tanFov * aspect + upZ * normY * tanFov;

  if (Math.abs(rayDirZ) < 0.0001 && Math.abs(rayDirX) < 0.0001 && Math.abs(rayDirY) < 0.0001) {
    return null;
  }

  const rows = cells.length;
  const cols = cells[0]?.length || 0;
  const invDx = Math.abs(rayDirX) > 1e-6 ? 1 / rayDirX : Infinity;
  const invDy = Math.abs(rayDirY) > 1e-6 ? 1 / rayDirY : Infinity;
  const invDz = Math.abs(rayDirZ) > 1e-6 ? 1 / rayDirZ : Infinity;

  let bestT = Infinity;
  let bestCell = null;
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const effTop = getEffectiveCellTopZ(cells, heights, tiles, geometry, cx, cy);
      const zMax = effTop <= -1.99 ? 0 : effTop;
      const zMin = Math.min(-2.0, zMax - 0.05);

      const tx1 = (cx - camX) * invDx;
      const tx2 = (cx + 1 - camX) * invDx;
      let tmin = Math.min(tx1, tx2);
      let tmax = Math.max(tx1, tx2);

      const ty1 = (cy - camY) * invDy;
      const ty2 = (cy + 1 - camY) * invDy;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));

      const tz1 = (zMin - camZ) * invDz;
      const tz2 = (zMax - camZ) * invDz;
      tmin = Math.max(tmin, Math.min(tz1, tz2));
      tmax = Math.min(tmax, Math.max(tz1, tz2));

      if (tmax >= Math.max(0, tmin) && tmin < bestT && tmax > 0) {
        const hitT = tmin > 0 ? tmin : tmax;
        if (hitT < bestT) {
          bestT = hitT;
          bestCell = { x: cx, y: cy };
        }
      }
    }
  }
  if (bestCell) return bestCell;

  if (Math.abs(rayDirZ) > 0.0001) {
    const tFloor = -camZ / rayDirZ;
    if (tFloor >= 0) {
      const fx = Math.floor(camX + tFloor * rayDirX);
      const fy = Math.floor(camY + tFloor * rayDirY);
      if (fx >= 0 && fx < cols && fy >= 0 && fy < rows) {
        return { x: fx, y: fy };
      }
    }
  }

  return null;
}
