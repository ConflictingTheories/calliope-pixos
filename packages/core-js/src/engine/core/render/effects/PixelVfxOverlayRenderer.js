/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import {
  createPixelFrame,
  clearPixelFrame,
  blitPixelFrameToCanvas,
} from '../../vfx/PixelVfxBuffer.js';
import {
  createPixelVfx,
  createTransition,
  hasPixelVfx,
  registerPxfxSource,
  registerVfxDefinition,
  registerVfxDefinitions,
  listPixelVfxByCategory,
} from '../../vfx/PixelVfxLibrary.js';

/**
 * Manages active dual-buffer pixel-art VFX and screen transitions rendered onto
 * the 2D HUD canvas overlay, including world-to-screen anchor projection.
 */
export default class PixelVfxOverlayRenderer {
  /**
   * @param {import('../../index.js').default} engine
   */
  constructor(engine) {
    this.engine = engine;
    /** @type {Array<{ fx: object, kind: string, type: string, anchor?: object|null, _resolve?: Function|null }>} */
    this.activeEffects = [];
    this.frame = null;
    /** Paused effects still draw but stop advancing their clocks. */
    this.paused = false;
    /** Global speed multiplier applied to VFX clocks (0 = frozen). */
    this.timeScale = 1;
  }

  /**
   * Pauses/resumes every active pixel VFX and transition clock.
   * @param {boolean} [paused=true]
   */
  setPaused(paused = true) {
    this.paused = Boolean(paused);
  }

  /**
   * Sets a global playback speed for active pixel VFX (1 = normal).
   * @param {number} scale
   */
  setTimeScale(scale = 1) {
    this.timeScale = Math.max(0, Number(scale) || 0);
  }

  /**
   * Registers a `.vfx.json`-style effect definition (or array of them) with the
   * shared pixel VFX library so it can be spawned via `playPixelVfx(defId)`.
   * @param {object|object[]} definitions
   * @returns {string[]}
   */
  registerVfxDefinitions(definitions) {
    return registerVfxDefinitions(definitions);
  }

  /**
   * Registers a single custom effect definition.
   * @param {object} definition
   * @returns {string}
   */
  registerVfxDefinition(definition) {
    return registerVfxDefinition(definition);
  }

  /**
   * Returns all registered pixel VFX metadata (id, category, label, duration).
   * @param {string|null} [category]
   */
  listVfx(category = null) {
    return listPixelVfxByCategory(category);
  }

  /**
   * Spawns a custom `.vfx.json` definition object directly as a one-shot effect
   * without pre-registering it (ad-hoc emitters, procedural variants).
   * @param {object} definition
   * @param {object} [options]
   * @returns {*|null}
   */
  playVfxDefinition(definition, options = {}) {
    if (!definition || typeof definition !== 'object') return null;
    if (typeof definition.create === 'function') {
      const fx = definition.create(options);
      const kind = String(definition.id || definition.preset || 'custom').toLowerCase();
      this.activeEffects.push({ fx, kind, type: 'vfx', anchor: null });
      this.engine._callbackManager?.emit?.('vfx:pixel', { kind, options });
      return fx;
    }
    const baseId = String(
      definition.preset || definition.base || definition.extends || definition.id || 'fire'
    ).toLowerCase();
    const overrides = definition.overrides || definition.options || {};
    const merged = { ...overrides, ...(options || {}) };
    if (options?.palette && overrides.palette && Array.isArray(overrides.palette)) {
      merged.palette = overrides.palette;
    }
    return this.playPixelVfx(baseId, merged);
  }

  /**
   * Stops every active effect immediately, resolving pending transitions.
   */
  stopAll() {
    this.clear();
  }

  /**
   * Removes effects of a specific kind (e.g. ambient loops) without clearing
   * the rest.
   * @param {string} kind
   * @returns {number} number removed
   */
  clearKind(kind) {
    const key = String(kind || '').toLowerCase();
    const before = this.activeEffects.length;
    this.activeEffects = this.activeEffects.filter(e => String(e.kind || '').toLowerCase() !== key);
    return before - this.activeEffects.length;
  }

  /**
   * Returns the number of currently active pixel effects.
   * @returns {number}
   */
  get activeCount() {
    return this.activeEffects.length;
  }

  /**
   * Resolves a sprite ID or world coordinate tuple to `[wx, wy, wz]`.
   * @param {string|null} spriteId
   * @param {number[]|null} fallbackPos
   * @param {number} [zOffset]
   * @returns {number[]|null}
   */
  _resolveWorldPoint(spriteId, fallbackPos, zOffset = 0.55) {
    const world = this.engine.spritz?.world || this.engine.world;
    const zone = world?.currentZone;
    if (spriteId) {
      const spr = zone?.getSpriteById?.(spriteId) || world?.spriteDict?.[spriteId] || null;
      if (spr && typeof spr.getVisualCenterWorldPos === 'function') {
        const yawDeg = this.engine.renderManager?.camera?.getEffectiveYawDeg?.();
        const [cx, cy, cz] = spr.getVisualCenterWorldPos(yawDeg);
        return [cx, cy, cz + (Number.isFinite(zOffset) ? zOffset : 0)];
      }
      if (spr?.pos) {
        const sx = Array.isArray(spr.pos) ? spr.pos[0] : spr.pos.x;
        const sy = Array.isArray(spr.pos) ? spr.pos[1] : spr.pos.y;
        const sz = Array.isArray(spr.pos) ? spr.pos[2] : spr.pos.z;
        return [
          sx,
          sy,
          (Number.isFinite(sz) ? sz : 0) + (Number.isFinite(zOffset) ? zOffset : 0.65),
        ];
      }
    }
    if (Array.isArray(fallbackPos) && fallbackPos.length >= 2) {
      const wx = Number(fallbackPos[0]);
      const wy = Number(fallbackPos[1]);
      let wz = fallbackPos[2] !== undefined ? Number(fallbackPos[2]) : undefined;
      if (!Number.isFinite(wz)) {
        const h = zone?.getHeight?.(wx + 0.5, wy + 0.5);
        wz = (Number.isFinite(h) ? h : 0) + (Number.isFinite(zOffset) ? zOffset : 0.55);
      }
      if (Number.isFinite(wx) && Number.isFinite(wy)) return [wx, wy, wz];
    }
    return null;
  }

  /**
   * @param {object} entry
   * @param {number} frameW
   * @param {number} frameH
   * @returns {{ x?: number, y?: number, visible: boolean, projected: boolean }}
   */
  resolveAnchor(entry, frameW, frameH) {
    const anchor = entry?.anchor;
    if (!anchor) return { visible: true, projected: false };
    if (anchor.space === 'screen') {
      if (!Number.isFinite(anchor.x) && !Number.isFinite(anchor.y)) {
        return { x: frameW * 0.5, y: frameH * 0.48, visible: true, projected: true };
      }
      return { visible: true, projected: false };
    }
    if (anchor.space === 'travel') {
      const p0 = this._resolveWorldPoint(anchor.originId, anchor.fromPos, anchor.zOffset);
      const p1 = this._resolveWorldPoint(anchor.targetId, anchor.toPos, anchor.zOffset);
      if (p0 && p1) {
        const duration = Math.max(0.05, Number(anchor.duration) || 0.65);
        const t = Math.max(0, Math.min(1, (entry.elapsed || 0) / duration));
        const wx = p0[0] + (p1[0] - p0[0]) * t;
        const wy = p0[1] + (p1[1] - p0[1]) * t;
        const wz = p0[2] + (p1[2] - p0[2]) * t;
        const proj = this.engine.projectWorldToScreen(wx, wy, wz, frameW, frameH);
        if (!proj) return { visible: true, projected: false };
        return { x: proj.x, y: proj.y, visible: proj.visible, projected: true };
      }
      const fallback = p1 || p0;
      if (fallback) {
        const proj = this.engine.projectWorldToScreen(
          fallback[0],
          fallback[1],
          fallback[2],
          frameW,
          frameH
        );
        if (proj) return { x: proj.x, y: proj.y, visible: proj.visible, projected: true };
      }
      return { x: frameW * 0.5, y: frameH * 0.48, visible: true, projected: true };
    }
    const world = this.engine.spritz?.world || this.engine.world;
    const zone = world?.currentZone;
    let wx = anchor.wx;
    let wy = anchor.wy;
    let wz = anchor.wz;
    if (anchor.targetId) {
      const pt = this._resolveWorldPoint(anchor.targetId, null, anchor.zOffset);
      if (pt) {
        [wx, wy, wz] = pt;
        anchor.wx = wx;
        anchor.wy = wy;
        anchor.wz = wz;
      } else if (!Number.isFinite(wx) || !Number.isFinite(wy)) {
        return { x: frameW * 0.5, y: frameH * 0.48, visible: true, projected: true };
      }
    }
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) {
      return { visible: true, projected: false };
    }
    if (!Number.isFinite(wz)) {
      const h = zone?.getHeight?.(wx + 0.5, wy + 0.5);
      wz = (Number.isFinite(h) ? h : 0) + (anchor.zOffset ?? 0.55);
    }
    const proj = this.engine.projectWorldToScreen(wx, wy, wz, frameW, frameH);
    if (!proj) return { visible: true, projected: false };
    return { x: proj.x, y: proj.y, visible: proj.visible, projected: true };
  }

  /**
   * Spawns a native dual-buffer pixel-art VFX onto the overlay.
   * @param {string} kind
   * @param {object} [options]
   */
  playPixelVfx(kind, options = {}) {
    if (typeof kind === 'string' && /\.pxfx$/i.test(kind.trim()) && !hasPixelVfx(kind)) {
      const clean = kind.trim().replace(/^\/+/, '');
      const zip = this.engine?.spritz?.zip || this.engine?.getPackageZip?.();
      const zipEntry = zip?.file?.(clean) || zip?.find?.(clean) || null;
      if (zipEntry) {
        const read =
          typeof zipEntry.async === 'function' ? zipEntry.async('string') : zipEntry.getText?.();
        if (read && typeof read.then === 'function') {
          read
            .then(src => {
              if (src) {
                const id = registerPxfxSource(src, clean);
                this.playPixelVfx(id, options);
              }
            })
            .catch(() => {});
          return null;
        }
      }
    }
    const fxOptions =
      options.params && typeof options.params === 'object'
        ? { ...options.params, ...options }
        : options;
    const fx = createPixelVfx(kind, fxOptions);
    const normalizedKind = String(kind || 'fire').toLowerCase();
    const isScreenKind =
      normalizedKind === 'rain' ||
      normalizedKind === 'embers' ||
      normalizedKind === 'snow' ||
      normalizedKind === 'firefly' ||
      normalizedKind === 'star_shower' ||
      normalizedKind === 'sakura_drift' ||
      normalizedKind === 'stardust' ||
      fxOptions.ambient === true;
    const explicitScreen = fxOptions.space === 'screen' || fxOptions.screen === true;
    const originId = fxOptions.originId || null;
    const targetId = fxOptions.targetId || fxOptions.spriteId || null;
    const fromPos = Array.isArray(fxOptions.fromPos) ? fxOptions.fromPos : null;
    const toPos = Array.isArray(fxOptions.toPos) ? fxOptions.toPos : null;
    const wp = Array.isArray(fxOptions.worldPos) ? fxOptions.worldPos : null;
    let anchor = null;
    if (explicitScreen && !Number.isFinite(fxOptions.x) && !Number.isFinite(fxOptions.y)) {
      anchor = { space: 'screen' };
    } else if (!isScreenKind && !explicitScreen) {
      if ((originId || fromPos) && (targetId || toPos)) {
        anchor = {
          space: 'travel',
          originId: originId ? String(originId) : null,
          targetId: targetId ? String(targetId) : null,
          fromPos,
          toPos,
          duration: Number(fxOptions.duration) || fx?.duration || 0.65,
          zOffset: Number.isFinite(fxOptions.zOffset) ? fxOptions.zOffset : 0.55,
        };
      } else if (targetId) {
        anchor = {
          space: 'world',
          targetId: String(targetId),
          zOffset: Number.isFinite(fxOptions.zOffset) ? fxOptions.zOffset : undefined,
        };
      } else if (toPos && toPos.length >= 2) {
        anchor = {
          space: 'world',
          wx: Number(toPos[0]),
          wy: Number(toPos[1]),
          wz: toPos[2] !== undefined ? Number(toPos[2]) : undefined,
          zOffset: Number.isFinite(fxOptions.zOffset) ? fxOptions.zOffset : 0.55,
        };
      } else if (wp && wp.length >= 2) {
        anchor = {
          space: 'world',
          wx: Number(wp[0]),
          wy: Number(wp[1]),
          wz: wp[2] !== undefined ? Number(wp[2]) : undefined,
          zOffset: Number.isFinite(fxOptions.zOffset) ? fxOptions.zOffset : 0.55,
        };
      } else if (
        fxOptions.space === 'world' ||
        fxOptions.z !== undefined ||
        (Number.isFinite(fxOptions.x) &&
          Number.isFinite(fxOptions.y) &&
          Boolean(
            this.engine.renderManager?.camera?.uViewMat && this.engine.renderManager?.uProjMat
          ))
      ) {
        anchor = {
          space: 'world',
          wx: Number(fxOptions.x),
          wy: Number(fxOptions.y),
          wz: fxOptions.z !== undefined ? Number(fxOptions.z) : undefined,
          zOffset: Number.isFinite(fxOptions.zOffset) ? fxOptions.zOffset : 0.55,
        };
      }
    }
    const entry = { fx, kind, type: 'vfx', anchor, elapsed: 0 };
    if (
      anchor &&
      this.engine.renderManager?.camera?.uViewMat &&
      this.engine.renderManager?.uProjMat
    ) {
      const hudW = Math.max(1, this.engine.hudCanvas?.width || this.engine.width || 320);
      const hudH = Math.max(1, this.engine.hudCanvas?.height || this.engine.height || 180);
      const targetH = 180;
      const targetW = Math.max(180, Math.min(640, Math.round(targetH * (hudW / hudH))));
      const resolved = this.resolveAnchor(entry, targetW, targetH);
      if (resolved.projected && typeof fx.setPosition === 'function') {
        fx.setPosition(resolved.x, resolved.y);
      }
    }
    this.activeEffects.push(entry);
    this.engine._callbackManager?.emit?.('vfx:pixel', { kind, options: fxOptions });
    return fx;
  }

  /**
   * Plays a native pixel-art screen transition (`bayer_fade`, `iris_wipe`, `battle_shatter`, etc.).
   * @param {string} [kind='bayer_fade']
   * @param {object} [options]
   * @returns {Promise<Promise>}
   */
  async playPixelTransition(kind = 'bayer_fade', options = {}) {
    const durationSec = (Number(options.duration ?? 600) || 600) / 1000;
    const tr = createTransition(kind, { ...options, duration: durationSec });
    const entry = { fx: tr, kind, type: 'transition', _resolve: null };
    this.activeEffects.push(entry);
    this.engine._callbackManager?.emit?.('transition:pixel', { kind, options });
    return new Promise(resolve => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(fallbackTimer);
        entry._resolve = null;
        resolve();
      };
      entry._resolve = finish;
      const fallbackMs = Math.max(50, Math.round(durationSec * 1000) + 120);
      const fallbackTimer = setTimeout(finish, fallbackMs);
    });
  }

  /**
   * Updates and renders all active pixel-art effects onto the engine's 2D HUD canvas.
   * @param {number} rawDelta
   */
  render(rawDelta) {
    const ctx = this.engine.ctx;
    const hudCanvas = this.engine.hudCanvas;
    if (this.activeEffects.length === 0 || !ctx || !hudCanvas) return;

    const hudW = Math.max(1, hudCanvas.width || this.engine.width || 320);
    const hudH = Math.max(1, hudCanvas.height || this.engine.height || 180);
    const targetH = 180;
    const targetW = Math.max(180, Math.min(640, Math.round(targetH * (hudW / hudH))));
    if (!this.frame || this.frame.w !== targetW || this.frame.h !== targetH) {
      this.frame = createPixelFrame(targetW, targetH);
    }
    clearPixelFrame(this.frame);
    const stepDelta = this.paused ? 0 : rawDelta * this.timeScale;
    for (const entry of this.activeEffects) {
      entry.elapsed = (entry.elapsed || 0) + stepDelta;
      entry.fx.update(stepDelta);
      const resolved = this.resolveAnchor(entry, this.frame.w, this.frame.h);
      if (!resolved.visible) continue;
      if (resolved.projected && typeof entry.fx.setPosition === 'function') {
        entry.fx.setPosition(resolved.x, resolved.y);
      }
      entry.fx.draw(this.frame, 'back');
      entry.fx.draw(this.frame, 'front');
    }
    const list = this.activeEffects;
    let write = 0;
    for (let i = 0; i < list.length; i++) {
      const entry = list[i];
      if (entry.fx.done()) {
        entry._resolve?.();
      } else {
        if (write !== i) list[write] = entry;
        write++;
      }
    }
    if (write !== list.length) list.length = write;
    blitPixelFrameToCanvas(this.frame, ctx, 0, 0, hudW, hudH);
  }

  clear() {
    for (const entry of this.activeEffects) {
      entry?._resolve?.();
    }
    this.activeEffects = [];
    this.frame = null;
  }
}
