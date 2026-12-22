/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { create, translate, rotate } from '../../utils/math/matrix4.js';

export const DECAL_SHAPES = ['circle', 'ring', 'scorch', 'rune', 'puddle', 'crack'];

/**
 * DecalManager — Lightweight ground/surface decal system for 2.5D HD worlds.
 * Renders scorch marks, cracks, puddles, footprints, and magic runes flush
 * against terrain using clip-space Z-bias (`uDepthBias`) to avoid Z-fighting.
 */
export default class DecalManager {
  /**
   * @param {import('./RenderManager.js').default} renderManager
   */
  constructor(renderManager, opts = {}) {
    this.renderManager = renderManager;
    this.engine = renderManager?.engine || null;
    /** @type {Array<Record<string, any>>} */
    this.decals = [];
    /** @type {number} */
    this.maxDecals = Math.max(1, Number(opts.maxDecals) || 256);
    /** @type {number} */
    this._nextId = 1;
    /** @type {number} */
    this._lastUpdateMs = 0;
    /** @type {WebGLBuffer|null} */
    this._posBuf = null;
    /** @type {WebGLBuffer|null} */
    this._uvBuf = null;
    /** @type {Map<string, WebGLTexture>} */
    this._shapeTextures = new Map();
  }

  /**
   * Spawns a new surface decal.
   * @param {object} [opts={}]
   * @param {string} [opts.id]
   * @param {number[]|{x:number,y:number,z?:number}} [opts.pos=[0,0,0]]
   * @param {number|number[]} [opts.size=1.0]
   * @param {number} [opts.rotation=0] - Z rotation in radians.
   * @param {number[]} [opts.color=[1,1,1]] - RGB 0..1 tint.
   * @param {number} [opts.opacity=0.85]
   * @param {'circle'|'ring'|'scorch'|'rune'|'puddle'|'crack'} [opts.shape='circle']
   * @param {number} [opts.ttl=0] - Lifetime in ms (0 = permanent until cleared).
   * @param {number} [opts.fadeOutMs=500] - Fade-out window before expiry.
   * @param {number} [opts.zBias=0.0015] - Clip-space Z-bias to prevent Z-fighting.
   * @param {boolean} [opts.unlit=false] - Whether decal ignores scene lighting (e.g. glowing rune).
   * @param {number} [opts.wetness] - Surface wetness override (defaults to 0.92 for puddles).
   * @returns {Record<string, any>}
   */
  addDecal(opts = {}) {
    const rawPos =
      opts.pos ||
      opts.position ||
      (opts.x !== undefined || opts.y !== undefined
        ? [opts.x ?? 0, opts.y ?? 0, opts.z ?? 0]
        : [0, 0, 0]);
    const pos = Array.isArray(rawPos)
      ? [Number(rawPos[0]) || 0, Number(rawPos[1]) || 0, Number(rawPos[2]) || 0]
      : [Number(rawPos.x) || 0, Number(rawPos.y) || 0, Number(rawPos.z) || 0];
    const rawSize = opts.size ?? 1.0;
    const size = Array.isArray(rawSize)
      ? [Math.max(0.05, Number(rawSize[0]) || 1), Math.max(0.05, Number(rawSize[1]) || 1)]
      : [Math.max(0.05, Number(rawSize) || 1), Math.max(0.05, Number(rawSize) || 1)];
    const shape = DECAL_SHAPES.includes(opts.shape) ? opts.shape : 'circle';
    const rawColor = Array.isArray(opts.color) ? opts.color : null;
    const defaultColors = {
      circle: [0.12, 0.12, 0.16],
      ring: [0.35, 0.78, 1.0],
      scorch: [0.08, 0.06, 0.05],
      rune: [0.45, 0.85, 1.0],
      puddle: [0.32, 0.44, 0.56],
      crack: [0.12, 0.1, 0.09],
    };
    const color = rawColor
      ? [Number(rawColor[0] ?? 1), Number(rawColor[1] ?? 1), Number(rawColor[2] ?? 1)]
      : defaultColors[shape];

    const id = opts.id || `decal_${this._nextId++}`;
    const decal = {
      id,
      pos,
      size,
      rotation: Number(opts.rotation) || 0,
      color,
      opacity: Math.max(0, Math.min(1, opts.opacity ?? 0.85)),
      shape,
      ttl: Math.max(0, Number(opts.ttl) || 0),
      age: 0,
      fadeOutMs: Math.max(0, Number(opts.fadeOutMs ?? 500)),
      zBias: Number.isFinite(Number(opts.zBias)) ? Number(opts.zBias) : 0.0015,
      unlit: opts.unlit !== undefined ? Boolean(opts.unlit) : shape === 'rune',
      wetness: opts.wetness !== undefined ? Number(opts.wetness) : shape === 'puddle' ? 0.92 : 0.0,
    };

    const existingIdx = this.decals.findIndex(d => d.id === id);
    if (existingIdx >= 0) {
      this.decals[existingIdx] = decal;
    } else {
      this.decals.push(decal);
      if (this.decals.length > this.maxDecals) {
        this.decals.shift();
      }
    }
    return decal;
  }

  /**
   * Removes a decal by ID.
   * @param {string} id
   * @returns {boolean}
   */
  removeDecal(id) {
    const before = this.decals.length;
    this.decals = this.decals.filter(d => d.id !== id);
    return this.decals.length !== before;
  }

  /**
   * Removes all decals whose ID starts with the given prefix (e.g. `zone:plaza:`).
   * @param {string} prefix
   * @returns {number} Number of decals removed.
   */
  removeByPrefix(prefix) {
    if (!prefix) return 0;
    const before = this.decals.length;
    this.decals = this.decals.filter(d => typeof d.id !== 'string' || !d.id.startsWith(prefix));
    return before - this.decals.length;
  }

  /**
   * Clears all active decals.
   */
  clear() {
    this.decals = [];
  }

  /**
   * Advances timed decals and prunes expired ones.
   * @param {number} timestampMs
   */
  update(timestampMs) {
    if (this.decals.length === 0) {
      this._lastUpdateMs = timestampMs || 0;
      return;
    }
    const now = Number.isFinite(timestampMs) ? timestampMs : 0;
    const dt =
      this._lastUpdateMs > 0 && now >= this._lastUpdateMs
        ? Math.min(250, now - this._lastUpdateMs)
        : 16;
    this._lastUpdateMs = now;

    const keptLen = this.decals.length;
    let write = 0;
    for (let i = 0; i < keptLen; i++) {
      const d = this.decals[i];
      d.age += dt;
      if (d.ttl > 0 && d.age >= d.ttl) continue;
      if (write !== i) this.decals[write] = d;
      write++;
    }
    if (write !== keptLen) this.decals.length = write;
  }

  /**
   * Lazily allocates the unit quad buffers for decal rendering.
   * @private
   */
  _ensureBuffers() {
    const gl = this.engine?.gl;
    if (!gl) return false;
    if (!this._posBuf) {
      this._posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this._posBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([
          -0.5, -0.5, 0.015, 0.5, -0.5, 0.015, 0.5, 0.5, 0.015, -0.5, -0.5, 0.015, 0.5, 0.5, 0.015,
          -0.5, 0.5, 0.015,
        ]),
        gl.STATIC_DRAW
      );
      this._posBuf.itemSize = 3;
      this._posBuf.numItems = 6;
    }
    if (!this._uvBuf) {
      this._uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this._uvBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]),
        gl.STATIC_DRAW
      );
      this._uvBuf.itemSize = 2;
      this._uvBuf.numItems = 6;
    }
    return true;
  }

  /**
   * Lazily creates a procedural WebGL texture for a decal shape.
   * Returns null in headless environments without 2D canvas support.
   * @private
   * @param {string} shape
   * @returns {WebGLTexture|null}
   */
  _getShapeTexture(shape) {
    if (this._shapeTextures.has(shape)) return this._shapeTextures.get(shape);
    const gl = this.engine?.gl;
    if (!gl || typeof document === 'undefined') return null;

    try {
      const size = 64;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext?.('2d');
      if (!ctx) return null;

      const cx = size / 2;
      const cy = size / 2;
      const r = size * 0.44;
      ctx.clearRect(0, 0, size, size);

      if (shape === 'ring' || shape === 'rune') {
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = shape === 'rune' ? 3 : 5;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
        ctx.stroke();
        if (shape === 'rune') {
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, r * 0.58, 0, Math.PI * 2);
          ctx.stroke();
          for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(a) * r * 0.58, cy + Math.sin(a) * r * 0.58);
            ctx.lineTo(cx + Math.cos(a) * r * 0.85, cy + Math.sin(a) * r * 0.85);
            ctx.stroke();
          }
        }
      } else if (shape === 'crack') {
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 5; i++) {
          const a = (i * Math.PI * 2) / 5 + 0.25;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * r * 0.45, cy + Math.sin(a) * r * 0.45);
          ctx.lineTo(cx + Math.cos(a + 0.18) * r * 0.9, cy + Math.sin(a + 0.18) * r * 0.9);
          ctx.stroke();
        }
      } else {
        const grad = ctx.createRadialGradient(cx, cy, r * 0.12, cx, cy, r);
        if (shape === 'puddle') {
          grad.addColorStop(0, 'rgba(255,255,255,0.82)');
          grad.addColorStop(0.75, 'rgba(255,255,255,0.68)');
          grad.addColorStop(1, 'rgba(255,255,255,0.0)');
        } else if (shape === 'scorch') {
          grad.addColorStop(0, 'rgba(255,255,255,0.95)');
          grad.addColorStop(0.55, 'rgba(255,255,255,0.6)');
          grad.addColorStop(1, 'rgba(255,255,255,0.0)');
        } else {
          grad.addColorStop(0, 'rgba(255,255,255,0.95)');
          grad.addColorStop(0.7, 'rgba(255,255,255,0.75)');
          grad.addColorStop(1, 'rgba(255,255,255,0.0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this._shapeTextures.set(shape, tex);
      return tex;
    } catch {
      return null;
    }
  }

  /**
   * Renders all active decals onto the scene terrain using the canonical main shader.
   * @returns {number} Number of decals rendered.
   */
  render() {
    if (this.decals.length === 0) return 0;
    const rm = this.renderManager;
    const gl = this.engine?.gl;
    const shader = rm?.shaderProgram;
    if (!rm || !gl || !shader || rm.isShadowPass || rm.isPickerPass) return 0;
    if (!this._ensureBuffers()) return 0;

    gl.useProgram(shader);
    gl.depthMask?.(false);

    if (shader.aVertexNormal !== -1 && shader.aVertexNormal !== undefined) {
      gl.disableVertexAttribArray?.(shader.aVertexNormal);
      gl.vertexAttrib3f?.(shader.aVertexNormal, 0, 0, 1);
    }

    rm.bindBuffer(this._posBuf, shader.aVertexPosition);
    if (shader.aTextureCoord !== -1 && shader.aTextureCoord !== undefined) {
      rm.bindBuffer(this._uvBuf, shader.aTextureCoord);
    }

    const model = this._scratchModel || (this._scratchModel = create());
    const posScratch = this._scratchPos || (this._scratchPos = [0, 0, 0]);
    const scaleScratch = this._scratchScale || (this._scratchScale = [1, 1, 1]);
    const colorScratch = this._scratchColor || (this._scratchColor = [1, 1, 1, 1]);
    const idScratch = this._scratchId || (this._scratchId = [0, 0, 0, 0]);
    const zAxis = this._zAxis || (this._zAxis = [0, 0, 1]);
    const frustum =
      rm.frustumCuller?.enabled && rm.uProjMat && rm.camera?.uViewMat ? rm.frustumCuller : null;
    const cCenter = this._scratchCullCenter || (this._scratchCullCenter = { x: 0, y: 0, z: 0 });
    let lastTex = null;

    let drawn = 0;
    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i];
      let alpha = d.opacity;
      if (d.ttl > 0 && d.fadeOutMs > 0) {
        const remaining = d.ttl - d.age;
        if (remaining < d.fadeOutMs) {
          alpha *= Math.max(0, remaining / d.fadeOutMs);
        }
      }
      if (alpha <= 0.01) continue;

      if (frustum) {
        cCenter.x = d.pos[0] + 0.5;
        cCenter.y = d.pos[1] + 0.5;
        cCenter.z = d.pos[2];
        const radius = Math.max(d.size[0], d.size[1]) + 1.0;
        if (!frustum.isSphereVisible(cCenter, radius)) continue;
      }

      const tex = this._getShapeTexture(d.shape);
      if (tex && tex !== lastTex) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        lastTex = tex;
      }

      rm.mvPushMatrix();
      model.fill(0);
      model[0] = 1;
      model[5] = 1;
      model[10] = 1;
      model[15] = 1;
      posScratch[0] = d.pos[0] + 0.5;
      posScratch[1] = d.pos[1] + 0.5;
      posScratch[2] = d.pos[2];
      translate(model, model, posScratch);
      if (d.rotation) rotate(model, model, d.rotation, zAxis);
      rm.uModelMat = model;

      scaleScratch[0] = d.size[0];
      scaleScratch[1] = d.size[1];
      scaleScratch[2] = 1.0;
      colorScratch[0] = d.color[0];
      colorScratch[1] = d.color[1];
      colorScratch[2] = d.color[2];
      colorScratch[3] = alpha;

      shader.setMatrixUniforms({
        id: idScratch,
        scale: scaleScratch,
        sampler: tex ? 1.0 : 0.0,
        unlit: d.unlit,
        receiveShadow: !d.unlit,
        depthBias: d.zBias,
        usePbr: d.wetness > 0.01,
        roughness: d.wetness > 0.01 ? 0.1 : 0.7,
        wetness: d.wetness,
        colorMultiplier: colorScratch,
      });
      if (!tex && shader.uDiffuse) {
        gl.uniform3f?.(shader.uDiffuse, d.color[0], d.color[1], d.color[2]);
      }

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      rm.mvPopMatrix();
      drawn++;
    }

    gl.depthMask?.(true);
    if (shader.aVertexNormal !== -1 && shader.aVertexNormal !== undefined) {
      gl.enableVertexAttribArray?.(shader.aVertexNormal);
    }
    // Note: Do NOT call rm.activateShaderProgram() here — it resets _frameUniformsUploadedFrame
    // and forces a full re-upload of Frame/Light UBOs + Shadow uniforms!
    return drawn;
  }

  /**
   * Releases GPU buffers and procedural decal textures.
   */
  dispose() {
    const gl = this.engine?.gl;
    if (gl) {
      if (this._posBuf) gl.deleteBuffer?.(this._posBuf);
      if (this._uvBuf) gl.deleteBuffer?.(this._uvBuf);
      for (const tex of this._shapeTextures.values()) {
        if (tex) gl.deleteTexture?.(tex);
      }
    }
    this._posBuf = null;
    this._uvBuf = null;
    this._shapeTextures.clear();
    this.decals = [];
  }
}
