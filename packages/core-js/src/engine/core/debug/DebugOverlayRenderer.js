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

export { renderEditorOverlays } from './editorOverlayPass.js';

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
