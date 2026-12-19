/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * @fileoverview Speech class for PixoSpritz game engine.
 * Renders styled in-world floating speech bubbles above sprites and 3D objects,
 * distinct from bottom-screen HUD dialogue textboxes.
 */

import ActionQueue from '@Engine/core/queue/index.js';
import { textScrollBox } from '@Engine/core/hud/index.js';

export const SPEECH_BUBBLE_STYLES = Object.freeze({
  default: {
    bg: 'rgba(15, 23, 42, 0.92)',
    border: '#e2e8f0',
    text: '#f8fafc',
    speaker: '#38bdf8',
    tail: 'pointer',
  },
  thought: {
    bg: 'rgba(30, 27, 75, 0.90)',
    border: '#c4b5fd',
    text: '#f5f3ff',
    speaker: '#a78bfa',
    tail: 'dots',
    dashed: true,
  },
  shout: {
    bg: 'rgba(127, 29, 29, 0.95)',
    border: '#fbbf24',
    text: '#fef3c7',
    speaker: '#fde047',
    tail: 'pointer',
    bold: true,
  },
  whisper: {
    bg: 'rgba(15, 23, 42, 0.78)',
    border: '#94a3b8',
    text: '#cbd5e1',
    speaker: '#94a3b8',
    tail: 'pointer',
    italic: true,
  },
  emote: {
    bg: 'rgba(17, 24, 39, 0.92)',
    border: '#f472b6',
    text: '#fdf2f8',
    speaker: '#f472b6',
    tail: 'pointer',
    centered: true,
  },
  system: {
    bg: 'rgba(8, 47, 73, 0.94)',
    border: '#38bdf8',
    text: '#e0f2fe',
    speaker: '#7dd3fc',
    tail: 'pointer',
  },
});

/**
 * Creates a dedicated power-of-two offscreen canvas for a single sprite's speech bubble
 * so multiple sprites can display simultaneous bubbles without clobbering a shared canvas.
 * @param {HTMLCanvasElement|null} fallbackCanvas
 * @returns {HTMLCanvasElement|null}
 */
function createBubbleCanvas(fallbackCanvas) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    return c;
  }
  return fallbackCanvas || null;
}

/**
 * Wraps text into lines fitting within `maxWidth` pixels.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} maxWidth
 * @param {number} [maxLines=3]
 * @returns {string[]}
 */
function wrapBubbleLines(ctx, text, maxWidth, maxLines = 3) {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];
  const lines = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    const width =
      typeof ctx.measureText === 'function' ? ctx.measureText(next).width : next.length * 14;
    if (width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        lines.push(rest.length > 36 ? `${rest.slice(0, 33)}...` : rest);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

/**
 * Speech - Handles in-world floating speech bubbles above sprites and objects.
 */
export default class Speech {
  /**
   * Creates an instance of Speech.
   * @param {HTMLCanvasElement|null} canvas - Fallback canvas element.
   * @param {import('../index.js').default} engine - The game engine instance.
   * @param {string} id - The speech owner ID.
   */
  constructor(canvas, engine, id) {
    /** @type {string} */
    this.id = id;
    /** @type {import('../index.js').default} */
    this.engine = engine;
    /** @type {HTMLCanvasElement|null} */
    this.canvas = createBubbleCanvas(canvas);
    /** @type {CanvasRenderingContext2D|null} */
    this.ctx = this.canvas?.getContext?.('2d') || null;
    /** @type {WebGLTexture|null} */
    this.glTexture = engine?.gl?.createTexture?.() || null;
    /** @type {boolean} */
    this.loaded = false;
    /** @type {boolean} */
    this.active = false;
    /** @type {string} */
    this.text = '';
    /** @type {string} */
    this.style = 'default';
    /** @type {string|null} */
    this.speaker = null;
    /** @type {number|null} */
    this.expiresAt = null;
    /** @type {ActionQueue} */
    this.onLoadActions = new ActionQueue();
    this.loadImage();
  }

  /**
   * Runs an action when loaded or adds to queue.
   * @param {function(): void} action
   */
  runWhenLoaded = action => {
    if (this.loaded) action();
    else this.onLoadActions.add(action);
  };

  /**
   * Returns true when this bubble currently has active, unexpired content to render.
   * @param {number} [nowMs=Date.now()]
   * @returns {boolean}
   */
  isActive = (nowMs = Date.now()) => {
    if (!this.active || !this.text) return false;
    if (this.expiresAt != null && nowMs >= this.expiresAt) {
      this.active = false;
      this.text = '';
      this.expiresAt = null;
      return false;
    }
    return true;
  };

  /**
   * Uploads the current 2D bubble canvas into the WebGL texture.
   */
  loadImage = () => {
    const gl = this.engine?.gl;
    if (gl && this.glTexture && this.canvas) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.bindTexture(gl.TEXTURE_2D, this.glTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.canvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    }
    this.loaded = true;
    this.onLoadActions.run();
  };

  /**
   * Re-creates and re-uploads the speech texture after a WebGL context restore.
   */
  rehydrate = () => {
    const gl = this.engine?.gl;
    if (!gl) return;
    this.glTexture = gl.createTexture();
    this.loadImage();
  };

  /**
   * Binds the speech bubble texture to texture unit 0.
   */
  attach = () => {
    const gl = this.engine?.gl;
    if (!gl || !this.glTexture) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.glTexture);
    if (this.engine.renderManager?.shaderProgram?.samplerUniform) {
      gl.uniform1i(this.engine.renderManager.shaderProgram.samplerUniform, 0);
    }
  };

  /**
   * Shows a styled floating speech bubble above the owning entity.
   * @param {string} text
   * @param {{ duration?: number, style?: string, speaker?: string|null }} [options={}]
   */
  show = (text, options = {}) => {
    const clean = String(text ?? '').trim();
    if (!clean) {
      this.hide();
      return;
    }
    this.text = clean;
    this.style = options.style && SPEECH_BUBBLE_STYLES[options.style] ? options.style : 'default';
    this.speaker = options.speaker ? String(options.speaker) : null;
    const duration =
      options.duration === 0 || options.duration === null || options.duration === Infinity
        ? null
        : Math.max(250, Number(options.duration) || 3200);
    this.expiresAt = duration != null ? Date.now() + duration : null;
    this.active = true;
    this.renderBubble(clean, { style: this.style, speaker: this.speaker });
    this.loadImage();
  };

  /**
   * Hides and clears the active floating speech bubble.
   */
  hide = () => {
    this.active = false;
    this.text = '';
    this.speaker = null;
    this.expiresAt = null;
    this.clearHud();
  };

  /**
   * Clears the bubble canvas and resets active state.
   */
  clearHud = () => {
    this.active = false;
    this.text = '';
    this.expiresAt = null;
    if (this.ctx && this.canvas) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.loadImage();
    }
  };

  /**
   * Renders a styled floating speech bubble with rounded border and pointer tail onto the canvas.
   * @param {string} text
   * @param {{ style?: string, speaker?: string|null }} [options={}]
   */
  renderBubble = (text, options = {}) => {
    const ctx = this.ctx;
    const canvas = this.canvas;
    if (!ctx || !canvas) return;

    const palette = SPEECH_BUBBLE_STYLES[options.style] || SPEECH_BUBBLE_STYLES.default;
    const w = canvas.width || 512;
    const h = canvas.height || 256;

    ctx.clearRect(0, 0, w, h);
    ctx.save();

    const fontWeight = palette.bold ? '700 ' : '';
    const fontStyle = palette.italic ? 'italic ' : '';
    const fontSize = palette.centered ? 30 : 24;
    ctx.font = `${fontStyle}${fontWeight}${fontSize}px Inter, system-ui, sans-serif`;

    const padX = 24;
    const padY = 18;
    const maxTextW = w - padX * 2 - 24;
    const lines = wrapBubbleLines(ctx, text, maxTextW, 3);
    const lineHeight = fontSize + 8;
    const speakerHeight = options.speaker ? 24 : 0;

    let maxLineW = 0;
    for (const line of lines) {
      const lw =
        typeof ctx.measureText === 'function' ? ctx.measureText(line).width : line.length * 14;
      if (lw > maxLineW) maxLineW = lw;
    }
    if (options.speaker) {
      const sw =
        typeof ctx.measureText === 'function'
          ? ctx.measureText(options.speaker).width + 12
          : options.speaker.length * 12;
      if (sw > maxLineW) maxLineW = sw;
    }

    const boxW = Math.min(w - 24, Math.max(150, Math.ceil(maxLineW) + padX * 2));
    const boxH = Math.min(
      h - 46,
      Math.max(68, speakerHeight + lines.length * lineHeight + padY * 2)
    );
    const boxX = Math.round((w - boxW) / 2);
    const boxY = Math.round(h - 32 - boxH);
    const r = 16;

    // Rounded speech bubble path (with lineTo fallback for headless/jsdom canvas mocks)
    const curve =
      typeof ctx.quadraticCurveTo === 'function'
        ? (cx, cy, x, y) => ctx.quadraticCurveTo(cx, cy, x, y)
        : (_cx, _cy, x, y) => ctx.lineTo?.(x, y);
    ctx.beginPath?.();
    ctx.moveTo?.(boxX + r, boxY);
    ctx.lineTo?.(boxX + boxW - r, boxY);
    curve(boxX + boxW, boxY, boxX + boxW, boxY + r);
    ctx.lineTo?.(boxX + boxW, boxY + boxH - r);
    curve(boxX + boxW, boxY + boxH, boxX + boxW - r, boxY + boxH);
    if (palette.tail === 'pointer') {
      const midX = w / 2;
      ctx.lineTo?.(midX + 14, boxY + boxH);
      ctx.lineTo?.(midX, boxY + boxH + 22);
      ctx.lineTo?.(midX - 14, boxY + boxH);
    }
    ctx.lineTo?.(boxX + r, boxY + boxH);
    curve(boxX, boxY + boxH, boxX, boxY + boxH - r);
    ctx.lineTo?.(boxX, boxY + r);
    curve(boxX, boxY, boxX + r, boxY);
    ctx.closePath?.();

    ctx.fillStyle = palette.bg;
    ctx.fill();
    if (palette.dashed && typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([8, 6]);
    }
    ctx.lineWidth = 4;
    ctx.strokeStyle = palette.border;
    ctx.stroke();
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);

    // Thought bubble dots
    if (palette.tail === 'dots') {
      ctx.fillStyle = palette.bg;
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 3;
      for (const [dy, rad] of [
        [10, 7],
        [22, 4.5],
      ]) {
        ctx.beginPath();
        ctx.arc(w / 2, boxY + boxH + dy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Optional speaker label
    let textTop = boxY + padY;
    if (options.speaker) {
      ctx.font = '700 18px Inter, system-ui, sans-serif';
      ctx.fillStyle = palette.speaker;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(String(options.speaker), w / 2, textTop);
      textTop += speakerHeight;
    }

    // Message lines
    ctx.font = `${fontStyle}${fontWeight}${fontSize}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], w / 2, textTop + i * lineHeight);
    }

    ctx.restore();
  };

  /**
   * Legacy helper: writes centered text inside a floating bubble.
   * @param {string} text
   */
  writeText = text => {
    this.show(text, { duration: 4000 });
  };

  /**
   * Legacy helper: renders a scrolling textbox or floating bubble.
   * @param {string} text
   * @param {boolean} [scrolling=false]
   * @param {Record<string, any>} [options={}]
   * @returns {textScrollBox|null}
   */
  scrollText = (text, scrolling = false, options = {}) => {
    if (!scrolling && !options.legacyScrollBox) {
      this.show(text, options);
      return null;
    }
    if (!this.ctx || !this.canvas) return null;
    const txt = new textScrollBox(this.ctx);
    if (options.portrait) {
      txt.init(
        text,
        10,
        10,
        this.canvas.width - 20 - 84,
        (2 * this.canvas.height) / 3 - 20,
        options
      );
    } else {
      txt.init(text, 10, 10, this.canvas.width - 20, (2 * this.canvas.height) / 3 - 20, options);
    }
    txt.setOptions(options);
    if (scrolling) {
      txt.scroll((Math.sin(Date.now() / 3000) + 1) * txt.maxScroll * 0.5);
    }
    txt.render();
    this.active = Boolean(text);
    this.text = String(text || '');
    return txt;
  };

  /**
   * Releases WebGL texture resources.
   */
  dispose = () => {
    const gl = this.engine?.gl;
    if (gl && this.glTexture) {
      gl.deleteTexture(this.glTexture);
      this.glTexture = null;
    }
    this.active = false;
    this.text = '';
    this.expiresAt = null;
  };
}
