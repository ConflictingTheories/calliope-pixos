/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { Vector } from '../../utils/math/vector.js';

/**
 * @typedef {object} ParticleConfig
 * @property {number} [count=8] - Number of particles to emit.
 * @property {number} [life=1000] - Lifetime in milliseconds.
 * @property {number} [speed=0.02] - Initial speed.
 * @property {number} [spread=0.5] - Spread factor for direction.
 * @property {number} [size=0.5] - Particle size.
 * @property {number[]} [color=[1.0, 0.7, 0.2]] - RGB color array.
 * @property {number[]} [gravity=[0, -0.00098, 0]] - Gravity vector.
 * @property {number} [drag=0.995] - Drag coefficient.
 * @property {string} [preset] - Preset name for quick config.
 */

/**
 * @typedef {object} Particle
 * @property {number[]} pos - Position [x, y, z].
 * @property {number[]} vel - Velocity [vx, vy, vz].
 * @property {number} life - Total lifetime.
 * @property {number} age - Current age.
 * @property {number} size - Size scalar.
 * @property {number[]} color - RGB color.
 * @property {number[]} gravity - Gravity vector.
 * @property {number} drag - Drag coefficient.
 */

/**
 * ParticleManager - Manages particle effects in the Pixos game engine.
 * Handles emission, physics updates, and rendering of particles.
 */
export default class ParticleManager {
  /**
   * Creates an instance of ParticleManager.
   * @param {import('./RenderManager.js').default} renderManager - The render manager instance.
   */
  constructor(renderManager) {
    /** @type {import('./RenderManager.js').default} */
    this.renderManager = renderManager;
    /** @type {import('../index.js').default} */
    this.engine = renderManager.engine;
    /** @type {Particle[]} */
    this.particles = [];
    /** @type {Map<string, object>} */
    this.emitters = new Map();
    /** @type {boolean} */
    this.initialized = false;
    /** @type {WebGLBuffer|null} */
    this.vertexPosBuf = null;
    /** @type {WebGLBuffer|null} */
    this.vertexTexBuf = null;
    /** @type {number|null} */
    this.lastUpdateTime = null;

    // Instanced rendering buffers
    /** @type {WebGLBuffer|null} */
    this.instancePositionBuf = null;
    /** @type {WebGLBuffer|null} */
    this.instanceColorBuf = null;
    /** @type {WebGLBuffer|null} */
    this.instanceSizeBuf = null;
    /** @type {boolean} */
    this.useInstancing = true;
    /** @type {number} */
    this.maxInstances = 10000;
    /** @type {Float32Array|null} */
    this.instancePositions = null;
    /** @type {Float32Array|null} */
    this.instanceColors = null;
    /** @type {Float32Array|null} */
    this.instanceSizes = null;
  }

  /**
   * Initializes GL buffers. Called after RenderManager has initialized shaders/GL.
   * @returns {void}
   */
  init = () => {
    /** @type {WebGL2RenderingContext} */
    const gl = this.engine.gl;
    if (!gl) return;

    // A simple unit quad centered at origin (two triangles)
    const quad = [
      -0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, -0.5, 0,
    ];
    // Simple UVs (not used when not texturing)
    const uvs = [0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0];

    this.vertexPosBuf = this.renderManager.createBuffer(quad, gl.STATIC_DRAW, 3);
    this.vertexTexBuf = this.renderManager.createBuffer(uvs, gl.STATIC_DRAW, 2);

    // Initialize instanced rendering buffers
    this.initInstancedBuffers();

    this.initialized = true;
  };

  /**
   * Initializes buffers for instanced rendering.
   * @returns {void}
   */
  initInstancedBuffers = () => {
    const gl = this.engine.gl;
    if (!gl) return;

    // Pre-allocate typed arrays for instance data
    this.instancePositions = new Float32Array(this.maxInstances * 3);
    this.instanceColors = new Float32Array(this.maxInstances * 4);
    this.instanceSizes = new Float32Array(this.maxInstances);

    // Create instance buffers
    this.instancePositionBuf = gl.createBuffer();
    this.instanceColorBuf = gl.createBuffer();
    this.instanceSizeBuf = gl.createBuffer();
  };

  /**
   * Normalizes a 3D vector from JS Array, Vector, {x,y,z}, or Lua 1-indexed table {1,2,3}.
   * @private
   */
  _toVec3 = (val, fallback = [0, 0, 0]) => {
    if (val == null) return [...fallback];
    if (Array.isArray(val)) {
      return [
        Number(val[0] ?? fallback[0]) || 0,
        Number(val[1] ?? fallback[1]) || 0,
        Number(val[2] ?? fallback[2]) || 0,
      ];
    }
    if (typeof val.toArray === 'function') {
      return this._toVec3(val.toArray(), fallback);
    }
    if (typeof val === 'object') {
      if ('x' in val || 'y' in val || 'z' in val) {
        return [
          Number(val.x ?? fallback[0]) || 0,
          Number(val.y ?? fallback[1]) || 0,
          Number(val.z ?? fallback[2]) || 0,
        ];
      }
      if ('1' in val || '2' in val || '3' in val) {
        return [
          Number(val['1'] ?? fallback[0]) || 0,
          Number(val['2'] ?? fallback[1]) || 0,
          Number(val['3'] ?? fallback[2]) || 0,
        ];
      }
      if ('0' in val) {
        return [
          Number(val['0'] ?? fallback[0]) || 0,
          Number(val['1'] ?? fallback[1]) || 0,
          Number(val['2'] ?? fallback[2]) || 0,
        ];
      }
    }
    return [...fallback];
  };

  /**
   * Sorts particles back-to-front using camera view-space depth (vz ascending = farthest first).
   * Falls back to cameraPosition distance if no view matrix is available.
   * @private
   */
  _sortBackToFront = () => {
    const cam = this.renderManager?.camera;
    const v = cam?.uViewMat;
    if (v && v.length >= 16) {
      return [...this.particles].sort((a, b) => {
        const vzA = v[2] * a.pos[0] + v[6] * a.pos[1] + v[10] * a.pos[2] + v[14];
        const vzB = v[2] * b.pos[0] + v[6] * b.pos[1] + v[10] * b.pos[2] + v[14];
        return vzA - vzB;
      });
    }
    const cameraPos = cam?.cameraPosition || { x: 0, y: 0, z: 0 };
    return [...this.particles].sort((a, b) => {
      const distA =
        Math.pow(a.pos[0] - cameraPos.x, 2) +
        Math.pow(a.pos[1] - cameraPos.y, 2) +
        Math.pow(a.pos[2] - cameraPos.z, 2);
      const distB =
        Math.pow(b.pos[0] - cameraPos.x, 2) +
        Math.pow(b.pos[1] - cameraPos.y, 2) +
        Math.pow(b.pos[2] - cameraPos.z, 2);
      return distB - distA;
    });
  };

  /**
   * Updates instance buffers with current particle data.
   * @returns {number} Number of particles to render.
   */
  updateInstanceBuffers = () => {
    const gl = this.engine.gl;
    if (!gl || !this.particles.length) return 0;

    const count = Math.min(this.particles.length, this.maxInstances);
    const sortedParticles = this._sortBackToFront();

    // Fill instance arrays
    for (let i = 0; i < count; i++) {
      const p = sortedParticles[i];
      const lifeRatio = p.age / p.life;
      const alpha = Math.max(0, 1.0 - lifeRatio * lifeRatio);

      // Position (x, y, z)
      this.instancePositions[i * 3] = p.pos[0];
      this.instancePositions[i * 3 + 1] = p.pos[1];
      this.instancePositions[i * 3 + 2] = p.pos[2];

      // Color (r, g, b, a)
      this.instanceColors[i * 4] = p.color[0];
      this.instanceColors[i * 4 + 1] = p.color[1];
      this.instanceColors[i * 4 + 2] = p.color[2];
      this.instanceColors[i * 4 + 3] = alpha;

      // Size
      this.instanceSizes[i] = p.size;
    }

    // Upload to GPU
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instancePositionBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.instancePositions.subarray(0, count * 3), gl.DYNAMIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceColorBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.instanceColors.subarray(0, count * 4), gl.DYNAMIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceSizeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.instanceSizes.subarray(0, count), gl.DYNAMIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    return count;
  };

  /**
   * Registers a persistent looping particle emitter (e.g., drifting petals, fireflies, embers, fountain spray).
   * @param {string} id
   * @param {object} config
   */
  addEmitter = (id, config = {}) => {
    if (!id) return;
    const presetCfg = config.preset ? this.preset(config.preset) || {} : {};
    const merged = {
      id,
      rate: 4, // particles per second
      area: [1.0, 1.0, 0.2],
      position: [0, 0, 0],
      relativeToZone: false,
      accumMs: 0,
      elapsedMs: 0,
      ...presetCfg,
      ...config,
    };
    this.emitters.set(id, merged);
    return id;
  };

  /**
   * Emits a one-shot burst of particles from a preset or custom config.
   * @param {object} config
   */
  emitBurst = (config = {}) => {
    const presetCfg = config.preset ? this.preset(config.preset) || {} : {};
    const position = config.position || [0, 0, 0];
    this.emit(position, {
      ...presetCfg,
      ...config,
      count: config.count ?? presetCfg.count ?? 24,
    });
  };

  /**
   * Removes a persistent emitter by ID.
   * @param {string} id
   */
  removeEmitter = id => {
    this.emitters.delete(id);
  };

  /**
   * Removes all emitters whose IDs match the given prefix.
   * @param {string} prefix
   */
  removeByPrefix = prefix => {
    for (const key of this.emitters.keys()) {
      if (key.startsWith(prefix)) this.emitters.delete(key);
    }
  };

  /**
   * Emits particles based on a config object.
   * @param {number[]|Vector} [position=[0, 0, 0]] - Position [x, y, z] or Vector.
   * @param {ParticleConfig} [config={}] - Configuration for particles.
   * @returns {void}
   */
  emit = (position = [0, 0, 0], config = {}) => {
    let pos = this._toVec3(position, [0, 0, 0]);
    const x = pos[0] || 0;
    const y = pos[1] || 0;
    const zOffset = pos[2] || 0;
    let z = zOffset;
    if (config.relativeToZone !== false) {
      const zone = this.engine?.spritz?.world?.zoneContaining?.(x, y);
      if (zone && typeof zone.getHeight === 'function') {
        z += zone.getHeight(x, y);
      }
    }

    pos = [x, y, z];

    const c = Object.assign(
      {
        count: 8,
        life: 1000, // ms
        speed: 0.02,
        spread: 0.5,
        size: 0.5,
        color: [1.0, 0.7, 0.2],
        gravity: [0, 0, -0.00098],
        velocity: null,
        sway: 0,
        drag: 0.995,
        area: null,
      },
      config
    );

    const color = this._toVec3(c.color, [1.0, 0.7, 0.2]);
    const gravity = this._toVec3(c.gravity, [0, 0, -0.00098]);
    const baseV = c.velocity ? this._toVec3(c.velocity, [0, 0, 0]) : [0, 0, 0];
    const area = c.area ? this._toVec3(c.area, [0, 0, 0]) : null;
    const ax = area?.[0] ?? 0;
    const ay = area?.[1] ?? 0;
    const az = area?.[2] ?? 0;

    for (let i = 0; i < c.count; i++) {
      if (this.particles.length >= this.maxInstances) break;
      const sx = pos[0] + (ax ? (Math.random() - 0.5) * ax : 0);
      const sy = pos[1] + (ay ? (Math.random() - 0.5) * ay : 0);
      const sz = pos[2] + (az ? (Math.random() - 0.5) * az : 0);

      const rx = (Math.random() * 2 - 1) * c.spread;
      const ry = (Math.random() * 2 - 1) * c.spread;
      const rz = (Math.random() * 2 - 1) * c.spread;
      const vx = (baseV[0] || 0) + rx * c.speed * (0.5 + Math.random() * 1.5);
      const vy = (baseV[1] || 0) + ry * c.speed * (0.5 + Math.random() * 1.5);
      const vz = (baseV[2] || 0) + rz * c.speed * (0.5 + Math.random() * 1.5);

      const particle = {
        pos: [sx, sy, sz],
        vel: [vx, vy, vz],
        life: c.life * (0.8 + Math.random() * 0.4),
        age: 0,
        size: c.size * (0.8 + Math.random() * 0.6),
        color,
        gravity,
        drag: c.drag,
        sway: c.sway || 0,
        phase: Math.random() * Math.PI * 2,
      };
      this.particles.push(particle);
    }
  };

  /**
   * Returns a preset configuration for particles (world-space Z-up!).
   * @param {string} name - The preset name.
   * @returns {ParticleConfig|null} The preset config or null if not found.
   */
  preset = name => {
    switch ((name || '').toLowerCase()) {
      case 'sparks':
        return {
          count: 14,
          life: 650,
          speed: 0.005,
          velocity: [0, 0, 0.004],
          spread: 1.1,
          size: 0.16,
          color: [1.0, 0.85, 0.3],
          gravity: [0, 0, -0.000012],
        };
      case 'flame':
      case 'embers':
        return {
          count: 16,
          life: 1600,
          speed: 0.0012,
          velocity: [0, 0, 0.0022],
          spread: 0.7,
          size: 0.14,
          color: [1.0, 0.52, 0.15],
          gravity: [0, 0, 0.000002],
          sway: 0.0008,
          drag: 0.992,
        };
      case 'water':
      case 'fountain':
        return {
          count: 18,
          life: 900,
          speed: 0.0025,
          velocity: [0, 0, 0.0055],
          spread: 0.9,
          size: 0.14,
          color: [0.65, 0.85, 1.0],
          gravity: [0, 0, -0.000015],
          drag: 0.994,
        };
      case 'petals':
        return {
          count: 1,
          rate: 3.5,
          life: 4500,
          speed: 0.0007,
          velocity: [0.0006, 0.0002, -0.0012],
          spread: 0.8,
          size: 0.16,
          color: [1.0, 0.74, 0.84],
          gravity: [0, 0, -0.0000004],
          sway: 0.0012,
          drag: 0.996,
        };
      case 'pollen':
      case 'fireflies':
        return {
          count: 1,
          rate: 3.0,
          life: 3800,
          speed: 0.0006,
          velocity: [0, 0, 0.0005],
          spread: 1.0,
          size: 0.14,
          color: [0.85, 1.0, 0.45],
          gravity: [0, 0, 0],
          sway: 0.0014,
          drag: 0.996,
        };
      case 'weapon':
        return {
          count: 10,
          life: 550,
          speed: 0.006,
          spread: 0.6,
          size: 0.2,
          color: [1, 0.96, 0.55],
          gravity: [0, 0, -0.000006],
        };
      default:
        return null;
    }
  };

  /**
   * Updates particle physics & ticks persistent emitters. Timestamp in ms.
   * @param {number} timestamp - Current timestamp.
   * @returns {void}
   */
  update = timestamp => {
    if (!this.lastUpdateTime) this.lastUpdateTime = timestamp;
    const rawDt = timestamp - this.lastUpdateTime;
    this.lastUpdateTime = timestamp;
    if (!rawDt) return;
    const dt = Math.min(60, Math.max(0, rawDt));

    // Step persistent ambient emitters (and expire finite-duration emitters)
    for (const [id, emitter] of this.emitters.entries()) {
      if (emitter.duration > 0) {
        emitter.elapsedMs = (emitter.elapsedMs || 0) + dt;
        if (emitter.elapsedMs >= emitter.duration * 1000) {
          this.emitters.delete(id);
          continue;
        }
      }
      const rate = Number(emitter.rate) || 4;
      emitter.accumMs = (emitter.accumMs || 0) + dt;
      const intervalMs = 1000 / rate;
      if (emitter.accumMs >= intervalMs) {
        const bursts = Math.min(4, Math.floor(emitter.accumMs / intervalMs));
        emitter.accumMs -= bursts * intervalMs;
        this.emit(emitter.position || [0, 0, 0], {
          ...emitter,
          count: bursts,
        });
      }
    }

    // Update particle physics (Z-up world) with O(1) swap-remove
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.vel[0] += (p.gravity[0] || 0) * dt;
      p.vel[1] += (p.gravity[1] || 0) * dt;
      p.vel[2] += (p.gravity[2] || 0) * dt;
      const dragFactor = Math.pow(p.drag || 1, dt / 16.6667);
      p.vel[0] *= dragFactor;
      p.vel[1] *= dragFactor;
      p.vel[2] *= dragFactor;
      if (p.sway) {
        const t = (p.age + p.phase * 1000) * 0.003;
        p.pos[0] += Math.sin(t) * p.sway * dt;
        p.pos[1] += Math.cos(t * 0.8) * p.sway * dt;
      }
      p.pos[0] += p.vel[0] * dt;
      p.pos[1] += p.vel[1] * dt;
      p.pos[2] += p.vel[2] * dt;
      p.age += dt;
      if (p.age >= p.life) {
        const last = this.particles.length - 1;
        if (i !== last) this.particles[i] = this.particles[last];
        this.particles.pop();
      }
    }
  };

  /**
   * Renders particles using instanced rendering for optimal performance.
   * Falls back to individual draw calls if instancing is not available.
   * @returns {void}
   */
  render = () => {
    if (!this.initialized) this.init();
    if (!this.initialized) return;
    if (!this.particles.length) return;

    /** @type {import('./RenderManager.js').default} */
    const rm = this.renderManager;
    /** @type {WebGL2RenderingContext} */
    const gl = this.engine.gl;
    /** @type {WebGLProgram} */
    const shader = rm.particleShaderProgram;
    if (!shader) return;

    // Check for instanced rendering support (WebGL2)
    const supportsInstancing = typeof gl.drawArraysInstanced === 'function';

    if (supportsInstancing && this.useInstancing && shader.aInstancePosition >= 0) {
      this.renderInstanced();
    } else {
      this.renderNonInstanced();
    }
  };

  /**
   * Renders particles using WebGL2 instanced rendering.
   * Single draw call for all particles - massive performance improvement.
   * @returns {void}
   */
  renderInstanced = () => {
    const rm = this.renderManager;
    const gl = this.engine.gl;
    const shader = rm.particleShaderProgram;

    // Update instance buffers with current particle data
    const instanceCount = this.updateInstanceBuffers();
    if (instanceCount === 0) return;

    // Reset vertex attrib arrays
    for (let i = 0; i < 8; i++) {
      gl.disableVertexAttribArray(i);
    }

    gl.useProgram(shader);

    // Enable blending for transparency - additive blending for glow
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);

    // Bind quad vertex data (shared for all instances)
    gl.enableVertexAttribArray(shader.aVertexPosition);
    rm.bindBuffer(this.vertexPosBuf, shader.aVertexPosition);

    gl.enableVertexAttribArray(shader.aTextureCoord);
    rm.bindBuffer(this.vertexTexBuf, shader.aTextureCoord);

    // Bind instance position buffer
    if (shader.aInstancePosition >= 0) {
      gl.enableVertexAttribArray(shader.aInstancePosition);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instancePositionBuf);
      gl.vertexAttribPointer(shader.aInstancePosition, 3, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(shader.aInstancePosition, 1);
    }

    // Bind instance color buffer
    if (shader.aInstanceColor >= 0) {
      gl.enableVertexAttribArray(shader.aInstanceColor);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceColorBuf);
      gl.vertexAttribPointer(shader.aInstanceColor, 4, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(shader.aInstanceColor, 1);
    }

    // Bind instance size buffer
    if (shader.aInstanceSize >= 0) {
      gl.enableVertexAttribArray(shader.aInstanceSize);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceSizeBuf);
      gl.vertexAttribPointer(shader.aInstanceSize, 1, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(shader.aInstanceSize, 1);
    }

    // Set projection/view matrices
    if (shader.setMatrixUniforms) {
      shader.setMatrixUniforms({ instanced: true });
    }

    // Draw all particles in a single instanced call
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, instanceCount);

    // Reset divisors
    if (shader.aInstancePosition >= 0) {
      gl.vertexAttribDivisor(shader.aInstancePosition, 0);
      gl.disableVertexAttribArray(shader.aInstancePosition);
    }
    if (shader.aInstanceColor >= 0) {
      gl.vertexAttribDivisor(shader.aInstanceColor, 0);
      gl.disableVertexAttribArray(shader.aInstanceColor);
    }
    if (shader.aInstanceSize >= 0) {
      gl.vertexAttribDivisor(shader.aInstanceSize, 0);
      gl.disableVertexAttribArray(shader.aInstanceSize);
    }

    // Cleanup
    gl.depthMask(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disableVertexAttribArray(shader.aVertexPosition);
    gl.disableVertexAttribArray(shader.aTextureCoord);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.useProgram(null);
  };

  /**
   * Renders particles without instancing (fallback for older systems).
   * @returns {void}
   */
  renderNonInstanced = () => {
    const rm = this.renderManager;
    const gl = this.engine.gl;
    const shader = rm.particleShaderProgram;

    // Reset all vertex attrib arrays to prevent errors from other shaders
    for (let i = 0; i < 8; i++) {
      gl.disableVertexAttribArray(i);
    }

    // Use particle shader
    gl.useProgram(shader);

    // Enable blending for transparency - additive blending for glow effects
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

    // Disable depth writing (but keep depth test) for proper transparency
    gl.depthMask(false);

    // Enable vertex attributes for particle shader
    gl.enableVertexAttribArray(shader.aVertexPosition);
    gl.enableVertexAttribArray(shader.aTextureCoord);

    // Sort particles back-to-front in camera view space
    const sortedParticles = this._sortBackToFront();

    for (const p of sortedParticles) {
      rm.mvPushMatrix();

      // Set model matrix translation only (billboarding handled in shader)
      const m = rm.uModelMat;
      // Reset to identity
      for (let i = 0; i < 16; i++) m[i] = i % 5 === 0 ? 1 : 0;
      // Set translation
      m[12] = p.pos[0];
      m[13] = p.pos[1];
      m[14] = p.pos[2];

      // Calculate alpha based on particle age (fade out towards end of life)
      const lifeRatio = p.age / p.life;
      const alpha = Math.max(0, 1.0 - lifeRatio * lifeRatio); // Quadratic fade

      // Set scale and matrix uniforms with alpha
      const scaleVec = new Vector(p.size, p.size, p.size);
      shader.setMatrixUniforms({ scale: scaleVec, color: p.color, alpha: alpha, instanced: false });

      // Bind buffers and draw
      rm.bindBuffer(this.vertexPosBuf, shader.aVertexPosition);
      rm.bindBuffer(this.vertexTexBuf, shader.aTextureCoord);
      gl.drawArrays(gl.TRIANGLES, 0, this.vertexPosBuf.numItems);

      rm.mvPopMatrix();
    }

    // Restore depth mask and blending
    gl.depthMask(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    // Disable vertex attrib arrays to prevent WebGL state issues
    gl.disableVertexAttribArray(shader.aVertexPosition);
    gl.disableVertexAttribArray(shader.aTextureCoord);

    // cleanup
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.useProgram(null);
  };

  /**
   * Gets particle count for debugging/stats.
   * @returns {number} Current particle count.
   */
  getParticleCount = () => this.particles.length;

  /**
   * Clears all particles and persistent emitters.
   * @returns {void}
   */
  clear = () => {
    this.particles = [];
    this.emitters.clear();
    this.lastUpdateTime = null;
  };

  /**
   * Releases GL vertex and instancing buffers.
   * @returns {void}
   */
  dispose = () => {
    this.clear();
    const gl = this.engine?.gl;
    if (gl) {
      if (this.vertexPosBuf) gl.deleteBuffer(this.vertexPosBuf);
      if (this.vertexTexBuf) gl.deleteBuffer(this.vertexTexBuf);
      if (this.instancePositionBuf) gl.deleteBuffer(this.instancePositionBuf);
      if (this.instanceColorBuf) gl.deleteBuffer(this.instanceColorBuf);
      if (this.instanceSizeBuf) gl.deleteBuffer(this.instanceSizeBuf);
    }
    this.vertexPosBuf = null;
    this.vertexTexBuf = null;
    this.instancePositionBuf = null;
    this.instanceColorBuf = null;
    this.instanceSizeBuf = null;
    this.instancePositions = null;
    this.instanceColors = null;
    this.instanceSizes = null;
    this.initialized = false;
  };

  /**
   * Sets whether to use instanced rendering.
   * @param {boolean} enabled - Whether to use instancing.
   */
  setInstancingEnabled = enabled => {
    this.useInstancing = enabled;
  };
}
