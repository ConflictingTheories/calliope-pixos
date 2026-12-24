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

import { renderDebugMarker, renderDebugBox, renderTriggerVolume } from './debugPrimitives.js';

export { renderEditorOverlays } from './editorOverlayPass.js';
export {
  GEO_COLOR_RGB,
  LAYER_MARKER_COLORS,
  isPortalSprite,
  faceNormal,
  buildUnitCube,
  MARKER_CUBE,
  buildMarkerDiamond,
  MARKER_DIAMOND,
  ensureScratchBuffers,
  bindScratchTriangleBuffers,
  renderDebugMarker,
  renderDebugBox,
  renderTriggerVolume,
} from './debugPrimitives.js';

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
