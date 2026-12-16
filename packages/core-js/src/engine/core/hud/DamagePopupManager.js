/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

/**
 * DamagePopupManager - Projects 3D world coordinates to 2D HUD canvas space
 * and renders bouncing damage numbers, heal/resource popups, combo banners,
 * and phase-transition banners.
 */
export default class DamagePopupManager {
  /**
   * Creates a new DamagePopupManager instance.
   * @param {GLEngine} engine - Engine.
   */
  constructor(engine) {
    this.engine = engine;
    /** @type {Array<object>} */
    this.popups = [];
    /** @type {object|null} */
    this.banner = null;
    /** @type {object|null} */
    this.comboBanner = null;
  }

  /**
   * Spawns a bouncing damage/heal/status popup at 3D world position (x, y, z) or on a sprite (`opts.targetId`).
   * @param {number} x
   * @param {number} y
   * @param {number|string} value
   * @param {object} [opts] - { z, targetId, tileCenter, type: 'damage'|'crit'|'heal'|'sp'|'miss'|'nick', label }
   */
  spawn(x, y, value, opts = {}) {
    const type = opts.type || 'damage';
    const world = this.engine?.spritz?.world || this.engine?.world;
    const zone = world?.currentZone;
    let wx = Number(x) || 0;
    let wy = Number(y) || 0;
    let wz = opts.z;

    if (opts.targetId) {
      const spr =
        zone?.getSpriteById?.(opts.targetId) || world?.spriteDict?.[opts.targetId] || null;
      if (spr && typeof spr.getVisualCenterWorldPos === 'function') {
        const yawDeg = this.engine?.renderManager?.camera?.getEffectiveYawDeg?.();
        const [cx, cy, cz] = spr.getVisualCenterWorldPos(yawDeg);
        wx = cx;
        wy = cy;
        if (wz === undefined) wz = cz + 0.45;
      } else if (spr?.pos) {
        wx = (Array.isArray(spr.pos) ? spr.pos[0] : spr.pos.x) + 0.5;
        wy = (Array.isArray(spr.pos) ? spr.pos[1] : spr.pos.y) + 0.5;
        const baseZ = Array.isArray(spr.pos) ? spr.pos[2] : spr.pos.z;
        if (wz === undefined) wz = (Number.isFinite(baseZ) ? baseZ : 0) + 1.0;
      }
    } else if (opts.tileCenter !== false && Number.isInteger(wx) && Number.isInteger(wy)) {
      wx += 0.5;
      wy += 0.5;
    }

    const z = wz !== undefined ? wz : zone?.getHeight ? zone.getHeight(wx, wy) + 1.0 : 1.0;
    this.popups.push({
      x: wx,
      y: wy,
      z,
      text: type === 'miss' ? 'MISS!' : type === 'nick' ? 'NICK!' : String(value),
      label: opts.label || (type === 'crit' ? 'CRITICAL!' : ''),
      type,
      elapsed: 0,
      duration: opts.durationMs ?? 1250,
    });
  }

  /**
   * Clears all active popups and banners (e.g., on zone transition).
   */
  clear() {
    this.popups = [];
    this.banner = null;
    this.comboBanner = null;
  }

  /**
   * Shows an animated COMBO xN! or CHAIN xN! banner.
   * @param {number} count
   * @param {string} [title='COMBO']
   */
  showCombo(count, title = 'COMBO') {
    this.comboBanner = {
      count,
      title,
      elapsed: 0,
      duration: 1600,
    };
  }

  /**
   * Shows an animated turn or phase slash banner (e.g., "PLAYER TURN", "ENEMY TURN", "STAGE CLEAR!").
   * @param {string} text
   * @param {string} [color='#3b82f6']
   * @param {number} [durationMs=1400]
   */
  showBanner(text, color = '#3b82f6', durationMs = 1400) {
    this.banner = {
      text,
      color,
      elapsed: 0,
      duration: durationMs,
    };
  }

  /**
   * Projects 3D world position [x, y, z] to 2D canvas [sx, sy].
   * @param {number} wx - Wx.
   * @param {number} wy - Wy.
   * @param {number} wz - Wz.
   * @param {number} canvasWidth - Canvas width.
   * @param {number} canvasHeight - Canvas height.
   * @returns {number[]}
   */
  projectToScreen(wx, wy, wz, canvasWidth, canvasHeight) {
    const rm = this.engine?.renderManager;
    const cam = rm?.camera;
    if (!rm || !cam || !cam.uViewMat || !rm.uProjMat) {
      return [canvasWidth * 0.5, canvasHeight * 0.45];
    }
    const v = cam.uViewMat;
    const p = rm.uProjMat;
    const vx = v[0] * wx + v[4] * wy + v[8] * wz + v[12];
    const vy = v[1] * wx + v[5] * wy + v[9] * wz + v[13];
    const vz = v[2] * wx + v[6] * wy + v[10] * wz + v[14];
    const vw = v[3] * wx + v[7] * wy + v[11] * wz + v[15];

    const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12] * vw;
    const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13] * vw;
    const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15] * vw;

    if (Math.abs(cw) < 0.0001) return [canvasWidth * 0.5, canvasHeight * 0.5];
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    return [(ndcX * 0.5 + 0.5) * canvasWidth, (0.5 - ndcY * 0.5) * canvasHeight];
  }

  /**
   * Updates and renders all active popups & banners onto the 2D HUD context.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} dtMs
   */
  render(ctx, dtMs = 16.67) {
    if (!ctx) return;
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;

    const palette = {
      damage: '#ffffff',
      crit: '#fde047',
      heal: '#4ade80',
      sp: '#c084fc',
      miss: '#94a3b8',
      nick: '#fb923c',
    };

    // Update & render damage popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.elapsed += dtMs;
      if (p.elapsed >= p.duration) {
        this.popups.splice(i, 1);
        continue;
      }
      const t = p.elapsed / p.duration;
      const [sx, sy] = this.projectToScreen(p.x, p.y, p.z, w, h);
      // Bouncing arc in first 40%, then gentle float & fade
      const bounce =
        t < 0.4 ? Math.abs(Math.sin((t / 0.4) * Math.PI * 1.5)) * 28 : 28 + (t - 0.4) * 20;
      const alpha = t > 0.75 ? Math.max(0, 1 - (t - 0.75) / 0.25) : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (p.label) {
        ctx.font = 'bold 13px monospace';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#000000';
        ctx.strokeText(p.label, sx, sy - bounce - 20);
        ctx.fillStyle = '#facc15';
        ctx.fillText(p.label, sx, sy - bounce - 20);
      }

      const fontSize = p.type === 'crit' ? 28 : 22;
      ctx.font = `900 ${fontSize}px "Trebuchet MS", sans-serif`;
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#111827';
      ctx.strokeText(p.text, sx, sy - bounce);
      ctx.fillStyle = palette[p.type] || '#ffffff';
      ctx.fillText(p.text, sx, sy - bounce);
      ctx.restore();
    }

    // Combo Banner
    if (this.comboBanner) {
      const cb = this.comboBanner;
      cb.elapsed += dtMs;
      if (cb.elapsed >= cb.duration) {
        this.comboBanner = null;
      } else {
        const t = cb.elapsed / cb.duration;
        const alpha = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = 'right';
        ctx.font = '900 24px "Trebuchet MS", sans-serif';
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#000';
        const txt = `${cb.title} x${cb.count}!`;
        ctx.strokeText(txt, w - 24, 92);
        ctx.fillStyle = '#f97316';
        ctx.fillText(txt, w - 24, 92);
        ctx.restore();
      }
    }

    // Turn / Phase Slash Banner
    if (this.banner) {
      const b = this.banner;
      b.elapsed += dtMs;
      if (b.elapsed >= b.duration) {
        this.banner = null;
      } else {
        const t = b.elapsed / b.duration;
        const alpha = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1;
        ctx.save();
        ctx.globalAlpha = alpha * 0.92;
        ctx.fillStyle = '#090d16';
        ctx.fillRect(0, h * 0.4 - 32, w, 64);
        ctx.fillStyle = b.color;
        ctx.fillRect(0, h * 0.4 - 32, w, 4);
        ctx.fillRect(0, h * 0.4 + 28, w, 4);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 30px "Trebuchet MS", sans-serif';
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#000';
        ctx.strokeText(b.text, w / 2, h * 0.4);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(b.text, w / 2, h * 0.4);
        ctx.restore();
      }
    }
  }
}
