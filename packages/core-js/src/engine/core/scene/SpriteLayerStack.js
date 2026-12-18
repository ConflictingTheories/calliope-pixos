/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { resolveLayerZOrder } from 'pixospritz-specs';

/**
 * Converts a hex string (`#RGB`, `#RRGGBB`, `#RRGGBBAA`) or numeric array
 * into a normalized `[r, g, b, a]` tuple in `[0, 1]`.
 * @param {string|number[]|null|undefined} tint
 * @param {number} [opacity=1]
 * @returns {[number, number, number, number]}
 */
export function parseTintColor(tint, opacity = 1) {
  const alphaMul =
    typeof opacity === 'number' && Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;

  if (!tint) return [1, 1, 1, alphaMul];

  if (Array.isArray(tint) && tint.length >= 3) {
    const isByteScale = tint.some(v => Number(v) > 1);
    const div = isByteScale ? 255 : 1;
    const r = Math.max(0, Math.min(1, (Number(tint[0]) || 0) / div));
    const g = Math.max(0, Math.min(1, (Number(tint[1]) || 0) / div));
    const b = Math.max(0, Math.min(1, (Number(tint[2]) || 0) / div));
    const a =
      tint.length >= 4 && tint[3] !== undefined
        ? Math.max(0, Math.min(1, Number(tint[3]) / (Number(tint[3]) > 1 ? 255 : 1)))
        : 1;
    return [r, g, b, a * alphaMul];
  }

  if (typeof tint === 'string') {
    const hex = tint.trim().replace(/^#/, '');
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16) / 255;
      const g = parseInt(hex[1] + hex[1], 16) / 255;
      const b = parseInt(hex[2] + hex[2], 16) / 255;
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return [r, g, b, a * alphaMul];
      }
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16) / 255;
      const g = parseInt(hex.slice(2, 4), 16) / 255;
      const b = parseInt(hex.slice(4, 6), 16) / 255;
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return [r, g, b, a * alphaMul];
      }
    }
  }

  return [1, 1, 1, alphaMul];
}

/**
 * Multiplies two RGBA color multipliers component-wise.
 * @param {number[]|null|undefined} a
 * @param {number[]|null|undefined} b
 * @returns {[number, number, number, number]}
 */
export function multiplyColors(a, b) {
  const ca = a || [1, 1, 1, 1];
  const cb = b || [1, 1, 1, 1];
  return [
    (ca[0] ?? 1) * (cb[0] ?? 1),
    (ca[1] ?? 1) * (cb[1] ?? 1),
    (ca[2] ?? 1) * (cb[2] ?? 1),
    (ca[3] ?? 1) * (cb[3] ?? 1),
  ];
}

/**
 * Manages interchangeable sprite overlay layers (hair, outfit, armor, weapon,
 * shield, wings, status auras) with per-layer tinting and direction-aware depth sorting.
 */
export default class SpriteLayerStack {
  /**
   * @param {import('./Sprite.js').default|null} [sprite=null]
   */
  constructor(sprite = null) {
    this.sprite = sprite;
    /** @type {Map<string, object>} */
    this.layers = new Map();
    this._orderSeq = 0;
  }

  /**
   * Sets or replaces an overlay layer at `slot`.
   * @param {string} slot
   * @param {object} def
   * @param {object|null} [zip=null]
   * @returns {Promise<object>|object}
   */
  async setLayer(slot, def = {}, zip = null) {
    if (!slot) return null;
    const prev = this.layers.get(slot);
    const src = def.src ?? prev?.src ?? '';
    const entry = {
      slot,
      src,
      tint: def.tint ?? prev?.tint ?? '#ffffff',
      opacity: def.opacity ?? prev?.opacity ?? 1,
      zIndex: def.zIndex !== undefined ? def.zIndex : prev?.zIndex,
      dirZOrder: def.dirZOrder ?? prev?.dirZOrder ?? null,
      visible: def.visible !== undefined ? Boolean(def.visible) : true,
      offset: Array.isArray(def.offset) ? [...def.offset] : prev?.offset || [0, 0, 0],
      blend: def.blend ?? prev?.blend ?? 'normal',
      itemId: def.itemId !== undefined ? def.itemId : (prev?.itemId ?? null),
      source: def.source ?? prev?.source ?? 'appearance',
      texture: prev?.src === src ? prev?.texture || null : null,
      loaded: prev?.src === src ? Boolean(prev?.loaded) : false,
      _seq: prev?._seq ?? this._orderSeq++,
    };

    this.layers.set(slot, entry);

    const rm = this.sprite?.engine?.resourceManager;
    const effectiveZip = zip || this.sprite?._zip || null;
    if (src && rm) {
      // 1. Prefer binary assets bundled inside the active .pxa Memory Card Avatar Slot
      const bundleMgr = this.sprite?.engine?.avatarBundleManager;
      const pxaAssets = bundleMgr?.assets;
      let pxaBytes = null;
      if (pxaAssets instanceof Map && pxaAssets.size > 0) {
        const clean = String(src).replace(/^\/+/, '');
        const candidates = [
          src,
          clean,
          clean.replace(/^textures\//, ''),
          `textures/${clean}`,
        ];
        for (const c of candidates) {
          if (pxaAssets.has(c)) {
            pxaBytes = pxaAssets.get(c);
            break;
          }
        }
      }

      if (pxaBytes && typeof rm.loadTextureFromZip === 'function') {
        const avatarKey = bundleMgr.activeAvatarId || bundleMgr.avatarDoc?.id || 'byoc';
        const cacheKey = `pxa:${avatarKey}:${src}`;
        const pxaZipAdapter = {
          file: () => ({
            async: async () =>
              pxaBytes.buffer.slice(pxaBytes.byteOffset, pxaBytes.byteOffset + pxaBytes.byteLength),
          }),
        };
        const tex = await rm.loadTextureFromZip(cacheKey, pxaZipAdapter);
        entry.texture = tex;
        if (tex && typeof tex.runWhenLoaded === 'function') {
          tex.runWhenLoaded(() => {
            entry.loaded = true;
          });
        } else if (tex) {
          entry.loaded = true;
        }
      } else if (effectiveZip && typeof rm.loadTextureFromZip === 'function') {
        const tex = await rm.loadTextureFromZip(src, effectiveZip);
        entry.texture = tex;
        if (tex && typeof tex.runWhenLoaded === 'function') {
          tex.runWhenLoaded(() => {
            entry.loaded = true;
          });
        } else if (tex) {
          entry.loaded = true;
        }
      } else if (typeof rm.loadTexture === 'function') {
        const tex = rm.loadTexture(src);
        entry.texture = tex;
        if (tex && typeof tex.runWhenLoaded === 'function') {
          tex.runWhenLoaded(() => {
            entry.loaded = true;
          });
        } else if (tex) {
          entry.loaded = true;
        }
      }
    }

    return entry;
  }

  /**
   * Synchronous layer upsert for headless/state-only workflows.
   * @param {string} slot
   * @param {object} def
   * @returns {object|null}
   */
  setLayerSync(slot, def = {}) {
    if (!slot) return null;
    const prev = this.layers.get(slot);
    const entry = {
      slot,
      src: def.src ?? prev?.src ?? '',
      tint: def.tint ?? prev?.tint ?? '#ffffff',
      opacity: def.opacity ?? prev?.opacity ?? 1,
      zIndex: def.zIndex !== undefined ? def.zIndex : prev?.zIndex,
      dirZOrder: def.dirZOrder ?? prev?.dirZOrder ?? null,
      visible: def.visible !== undefined ? Boolean(def.visible) : true,
      offset: Array.isArray(def.offset) ? [...def.offset] : prev?.offset || [0, 0, 0],
      blend: def.blend ?? prev?.blend ?? 'normal',
      itemId: def.itemId !== undefined ? def.itemId : (prev?.itemId ?? null),
      source: def.source ?? prev?.source ?? 'appearance',
      texture: prev?.src === def.src ? prev?.texture || null : null,
      loaded: prev?.src === def.src ? Boolean(prev?.loaded) : false,
      _seq: prev?._seq ?? this._orderSeq++,
    };
    this.layers.set(slot, entry);
    return entry;
  }

  /**
   * Removes an overlay layer by slot.
   * @param {string} slot
   * @returns {boolean}
   */
  removeLayer(slot) {
    return this.layers.delete(slot);
  }

  /**
   * Clears all overlay layers (or only those matching `predicate`).
   * @param {function(object): boolean} [predicate]
   */
  clearLayers(predicate = null) {
    if (!predicate) {
      this.layers.clear();
      return;
    }
    for (const [slot, entry] of this.layers.entries()) {
      if (predicate(entry)) {
        this.layers.delete(slot);
      }
    }
  }

  /**
   * Updates tint on an existing slot.
   * @param {string} slot
   * @param {string|number[]} tint
   * @returns {boolean}
   */
  setLayerTint(slot, tint) {
    const entry = this.layers.get(slot);
    if (!entry) return false;
    entry.tint = tint;
    return true;
  }

  /**
   * Updates visibility on an existing slot.
   * @param {string} slot
   * @param {boolean} visible
   * @returns {boolean}
   */
  setLayerVisible(slot, visible) {
    const entry = this.layers.get(slot);
    if (!entry) return false;
    entry.visible = Boolean(visible);
    return true;
  }

  /**
   * @param {string} slot
   * @returns {object|null}
   */
  getLayer(slot) {
    return this.layers.get(slot) || null;
  }

  /**
   * Returns true if at least one visible overlay layer with a texture/src exists.
   * @returns {boolean}
   */
  hasVisibleLayers() {
    for (const entry of this.layers.values()) {
      if (entry.visible !== false && entry.src) return true;
    }
    return false;
  }

  /**
   * Loads an array of layer definitions into the stack.
   * @param {Array<object>} layerList
   * @param {object|null} [zip=null]
   * @returns {Promise<void>}
   */
  async loadLayers(layerList = [], zip = null) {
    if (!Array.isArray(layerList)) return;
    await Promise.all(
      layerList.filter(item => item && item.slot).map(item => this.setLayer(item.slot, item, zip))
    );
  }

  /**
   * Returns the ordered draw list combining the base sprite (`body` at z=0 unless
   * overridden by an explicit `body` layer) and all visible overlay layers sorted
   * back-to-front for `direction`.
   * @param {string} [direction='S']
   * @returns {Array<object>}
   */
  getSortedDrawList(direction = 'S') {
    const list = [];
    const hasExplicitBody = this.layers.has('body');

    if (!hasExplicitBody) {
      list.push({
        isBase: true,
        slot: 'body',
        z: resolveLayerZOrder('body', direction, 0),
        tint: '#ffffff',
        opacity: 1,
        offset: [0, 0, 0],
        _seq: -1,
      });
    }

    for (const entry of this.layers.values()) {
      if (entry.visible === false || !entry.src) continue;
      list.push({
        isBase: false,
        ...entry,
        z: resolveLayerZOrder(entry, direction, entry.zIndex),
      });
    }

    list.sort((a, b) => {
      if (a.z !== b.z) return a.z - b.z;
      return (a._seq ?? 0) - (b._seq ?? 0);
    });

    return list;
  }

  /**
   * Serializes layer definitions (excluding GPU texture handles).
   * @returns {Array<object>}
   */
  serialize() {
    const out = [];
    for (const entry of this.layers.values()) {
      out.push({
        slot: entry.slot,
        src: entry.src,
        tint: entry.tint,
        opacity: entry.opacity,
        ...(entry.zIndex !== undefined ? { zIndex: entry.zIndex } : {}),
        ...(entry.dirZOrder ? { dirZOrder: entry.dirZOrder } : {}),
        visible: entry.visible,
        offset: entry.offset,
        blend: entry.blend,
        ...(entry.itemId ? { itemId: entry.itemId } : {}),
        ...(entry.source ? { source: entry.source } : {}),
      });
    }
    return out;
  }

  /**
   * Replaces stack contents from serialized layer entries.
   * @param {Array<object>} data
   * @param {object|null} [zip=null]
   * @returns {Promise<void>}
   */
  async deserialize(data = [], zip = null) {
    this.clearLayers();
    await this.loadLayers(data, zip);
  }
}

/**
 * Pure Canvas 2D compositor for editor previews and flattening modular overlay
 * sheets into a single RGBA image.
 * @param {Array<{image: HTMLImageElement|HTMLCanvasElement, tint?: string|number[], opacity?: number, sx?: number, sy?: number, sw?: number, sh?: number, offset?: number[]}>} layers
 * @param {number} width
 * @param {number} height
 * @returns {HTMLCanvasElement}
 */
export function compositeLayersToCanvas(layers, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const scratch = document.createElement('canvas');
  scratch.width = canvas.width;
  scratch.height = canvas.height;
  const sctx = scratch.getContext('2d');
  sctx.imageSmoothingEnabled = false;

  for (const layer of layers || []) {
    if (!layer || !layer.image) continue;
    const img = layer.image;
    const sx = layer.sx ?? 0;
    const sy = layer.sy ?? 0;
    const sw = layer.sw ?? (img.naturalWidth || img.width || canvas.width);
    const sh = layer.sh ?? (img.naturalHeight || img.height || canvas.height);
    const ox = layer.offset?.[0] ?? 0;
    const oy = layer.offset?.[1] ?? 0;

    const [r, g, b, a] = parseTintColor(layer.tint, layer.opacity ?? 1);
    const needsTint = r < 0.996 || g < 0.996 || b < 0.996;

    ctx.save();
    ctx.globalAlpha = a;
    if (layer.blend === 'add') {
      ctx.globalCompositeOperation = 'lighter';
    } else if (layer.blend === 'multiply') {
      ctx.globalCompositeOperation = 'multiply';
    }

    if (!needsTint) {
      ctx.drawImage(img, sx, sy, sw, sh, ox, oy, canvas.width, canvas.height);
    } else {
      sctx.clearRect(0, 0, scratch.width, scratch.height);
      sctx.globalCompositeOperation = 'source-over';
      sctx.drawImage(img, sx, sy, sw, sh, 0, 0, scratch.width, scratch.height);
      sctx.globalCompositeOperation = 'multiply';
      sctx.fillStyle = `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
      sctx.fillRect(0, 0, scratch.width, scratch.height);
      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(img, sx, sy, sw, sh, 0, 0, scratch.width, scratch.height);
      sctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(scratch, ox, oy);
    }
    ctx.restore();
  }

  return canvas;
}
