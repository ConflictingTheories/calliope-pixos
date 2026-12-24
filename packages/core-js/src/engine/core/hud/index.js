/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import InventoryUI from './InventoryUI.js';
import DamagePopupManager from './DamagePopupManager.js';
import { ensureContrastColor } from '../../utils/color.js';
import { debug, debugWarn } from '../../utils/debugLogger.js';
import { projectWorldToScreen as projectWorldToScreenShared } from '../render/camera/CameraProjection.js';
import { TextScrollBox } from './TextScrollBox.js';
export { TextScrollBox };

export const minecraftia =
  typeof FontFace !== 'undefined'
    ? new FontFace('minecraftia', 'url(./pixospritz/font/minecraftia.ttf)')
    : null;

/**
 * Hud - Manages Heads-Up Display elements for the Pixos game engine.
 * Handles drawing buttons, text, mode labels, and scrolling textboxes.
 */
export default class Hud {
  /**
   * Creates an instance of Hud.
   * @param {GLEngine} engine - The main game engine instance.
   */
  constructor(engine) {
    /** @type {GLEngine} */
    this.engine = engine;
    /** @type {Image|null} */
    this.backdropImage = null;
    /** @type {Array} */
    this.cutoutImages = []; // Array of {image, position} objects
    /** @type {InventoryUI} */
    this.inventoryUI = new InventoryUI(engine);
    /** @type {DamagePopupManager} */
    this.damagePopups = new DamagePopupManager(engine);
    /** @type {Map<string, Object>} - Track active HUD elements */
    this.activeElements = new Map();
  }

  /**
   * Initializes the HUD context.
   */
  init = () => {
    // setup anything needed at the start (run once)
    /** @type {CanvasRenderingContext2D} */
    this.ctx = this.engine.ctx;
  };

  /**
   * Registers an active HUD element to be re-rendered each frame.
   * @param {string} id - Unique identifier for the element.
   * @param {Object} element - Element object with render() method.
   */
  registerElement = (id, element) => {
    if (element && typeof element.render === 'function') {
      this.activeElements.set(id, element);
    }
  };

  /**
   * Unregisters a HUD element.
   * @param {string} id - Unique identifier for the element.
   */
  unregisterElement = id => {
    this.activeElements.delete(id);
  };

  /**
   * Re-renders all active HUD elements.
   * Called after the game updates to ensure UI elements are visible.
   */
  renderActiveElements = () => {
    // Iterate through all active elements and call their render method
    for (const [id, element] of this.activeElements) {
      try {
        if (element && typeof element.render === 'function') {
          element.render();
        }
      } catch (e) {
        debugWarn('index', `Error rendering HUD element ${id}:`, e);
      }
    }
    if (this.damagePopups && this.ctx) {
      this.damagePopups.render(
        this.ctx,
        this.engine?.timer?.dtMs ?? this.engine?.timer?.deltaTime ?? 16.67
      );
    }
    this.renderActiveMenu();
  };

  /**
   * Renders the active data-driven menu managed by `engine.menuManager` (if open).
   * Resolves preset themes (including light parchment presets) and enforces WCAG
   * contrast so unpaired theme overrides never produce dark-on-dark or light-on-light text.
   */
  renderActiveMenu = () => {
    const active = this.engine?.menuManager?.getActive?.();
    const ctx = this.ctx;
    if (!active || !ctx) return;
    const rawTheme = this.engine?.spritz?.manifest?.theme || this.engine?.manifest?.theme || {};
    const PRESET_FALLBACKS = {
      'illuminated-parchment': {
        panelBg: 'rgba(243, 233, 208, 0.96)',
        panelBorder: '#8b6939',
        accentColor: '#9e2a2b',
        textColor: '#2b1e12',
        mutedTextColor: '#6b533b',
        selectionBg: 'rgba(158, 42, 43, 0.14)',
      },
      'storybook-walnut': {
        panelBg: 'rgba(42, 28, 18, 0.94)',
        panelBorder: '#d97706',
        accentColor: '#fbbf24',
        textColor: '#fef3c7',
        mutedTextColor: '#d6bc99',
        selectionBg: 'rgba(245, 158, 11, 0.22)',
      },
      'royal-velvet': {
        panelBg: 'rgba(28, 14, 46, 0.94)',
        panelBorder: '#a855f7',
        accentColor: '#e9d5ff',
        textColor: '#f8fafc',
        mutedTextColor: '#c4b5fd',
        selectionBg: 'rgba(168, 85, 247, 0.25)',
      },
      'obsidian-forge': {
        panelBg: 'rgba(18, 16, 20, 0.94)',
        panelBorder: '#f97316',
        accentColor: '#fdba74',
        textColor: '#f8fafc',
        mutedTextColor: '#cbd5e1',
        selectionBg: 'rgba(249, 115, 22, 0.24)',
      },
      'holo-terminal': {
        panelBg: 'rgba(6, 20, 30, 0.94)',
        panelBorder: '#06b6d4',
        accentColor: '#67e8f9',
        textColor: '#ecfeff',
        mutedTextColor: '#94a3b8',
        selectionBg: 'rgba(6, 182, 212, 0.22)',
      },
    };
    const presetTheme = (rawTheme.preset && PRESET_FALLBACKS[rawTheme.preset]) || {};
    const theme = { ...presetTheme, ...rawTheme };
    const panelBg = theme.panelBg || 'rgba(12, 16, 28, 0.92)';
    const panelBorder = theme.panelBorder || theme.accentColor || theme.accent || '#4ecdc4';
    const accent = ensureContrastColor(
      theme.accentColor || theme.accent || '#4ecdc4',
      panelBg,
      3.5
    );
    const textColor = ensureContrastColor(theme.textColor || theme.text || '#f8fafc', panelBg, 4.5);
    const textMuted = ensureContrastColor(
      theme.mutedTextColor || theme.textMuted || '#cbd5e1',
      panelBg,
      3.0
    );
    const fontFamily = theme.fontFamily || 'Inter, system-ui, sans-serif';
    const titleFont = theme.titleFontFamily || theme.titleFont || fontFamily;
    const cursorSymbol = theme.cursorSymbol || '▸';
    const selectionBg = theme.selectionBg || 'rgba(78, 205, 196, 0.22)';

    const items = Array.isArray(active.items) ? active.items : [];
    const cw = ctx.canvas?.width || 640;
    const ch = ctx.canvas?.height || 480;
    const boxW = Math.min(340, Math.max(200, Math.floor(cw * 0.45)));
    const rowH = 34;
    const headerH = active.title ? 38 : 16;
    const boxH = Math.min(ch - 32, headerH + items.length * rowH + 16);
    const x = Math.floor((cw - boxW) / 2);
    const y = Math.floor((ch - boxH) / 2);

    ctx.save();
    ctx.fillStyle = panelBg;
    ctx.strokeStyle = panelBorder;
    ctx.lineWidth = Number(theme.borderWidth) || 2;
    ctx.fillRect(x, y, boxW, boxH);
    ctx.strokeRect(x, y, boxW, boxH);

    if (active.title) {
      ctx.font = `bold 16px ${titleFont}`;
      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(active.title, x + boxW / 2, y + 20);
    }

    ctx.font = `14px ${fontFamily}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    items.forEach((item, idx) => {
      const iy = y + headerH + idx * rowH;
      const selected = idx === active.selection;
      if (selected) {
        ctx.fillStyle = selectionBg;
        ctx.fillRect(x + 8, iy, boxW - 16, rowH - 4);
      }
      ctx.fillStyle = item.enabled === false ? textMuted : selected ? textColor : textMuted;
      ctx.fillText(
        `${selected ? `${cursorSymbol} ` : '  '}${item.label || item.id}`,
        x + 16,
        iy + (rowH - 4) / 2
      );
    });
    ctx.restore();
  };

  /**
   * Draws a button with guaranteed WCAG contrast and null-safe defaults.
   * @param {string} text
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   * @param {*} colours
   */
  drawButton = (text, x, y, w, h, colours) => {
    const { ctx } = this;
    if (!ctx) return;
    const bg = colours?.background || '#1e293b';
    const fg = ensureContrastColor(colours?.text || '#f8fafc', bg, 4.5);

    ctx.save();
    this.applyStyle({
      font: "bold 18px 'minecraftia', 'JetBrains Mono', ui-monospace, system-ui, sans-serif",
      textAlign: 'center',
      textBaseline: 'middle',
      fillStyle: bg,
      globalAlpha: 1.0,
    });

    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.fill();

    // Subtle sheen that preserves button text contrast
    const grad = ctx.createLinearGradient(x, y, x, y + h / 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
    ctx.fillStyle = grad;
    ctx.globalAlpha = 0.65;
    ctx.fillRect(x, y, w, h / 2);

    ctx.globalAlpha = 1.0;
    ctx.fillStyle = fg;
    ctx.fillText(text, x + w / 2, y + h / 2);

    ctx.beginPath();
    ctx.strokeStyle = fg;
    ctx.globalAlpha = 0.55;
    ctx.rect(x, y, w, h);
    ctx.stroke();
    ctx.restore();
  };

  /**
   * Clears the HUD overlay.
   */
  clearHud = () => {
    this.ctx.clearRect(0, 0, this.engine.ctx.canvas.width, this.engine.ctx.canvas.height);
  };

  /**
   * Renders the inventory UI if visible.
   */
  renderInventory = () => {
    if (this.inventoryUI) {
      this.inventoryUI.render();
    }
  };

  /**
   * Handles canvas resize events. Updates internal references if needed.
   * @param {number} width - The new canvas width.
   * @param {number} height - The new canvas height.
   * @returns {void}
   */
  handleResize = (width, height) => {
    // HUD context is directly tied to the canvas, so it automatically
    // reflects the new dimensions. This hook is available for any
    // HUD-specific resize handling if needed in the future.
    // Re-acquire context reference in case it changed
    this.ctx = this.engine.ctx;
  };

  /**
   * Sets the backdrop image for cutscenes.
   * @param {Image|null} image - The backdrop image.
   */
  setBackdrop = image => {
    this.backdropImage = image;
  };

  /**
   * Sets the cutout images for cutscenes.
   * @param {Array} cutouts - Array of {image, position} objects.
   */
  setCutouts = cutouts => {
    this.cutoutImages = cutouts;
  };

  /**
   * Applies style configuration to the canvas context.
   * @param {Object} styleConfig - The style properties to apply.
   * @param {string} [styleConfig.font='20px minecraftia'] - Font style.
   * @param {string} [styleConfig.textAlign='center'] - Text alignment.
   * @param {string} [styleConfig.textBaseline='middle'] - Text baseline.
   * @param {string} [styleConfig.fillStyle='#ffffff'] - Fill color.
   * @param {number} [styleConfig.globalAlpha=1.0] - Global alpha.
   */
  applyStyle = styleConfig => {
    // Apply style to the context
    const defaultStyle = {
      font: '20px minecraftia',
      textAlign: 'center',
      textBaseline: 'middle',
      fillStyle: '#ffffff',
      globalAlpha: 1.0,
    };

    Object.assign(this.ctx, defaultStyle, styleConfig);
  };

  /**
   * Draws the active mode name in the HUD (top-left).
   */
  drawModeLabel = () => {
    if (!this.engine?.debug) return;
    try {
      const mode = this.engine?.spritz?.world?.modeManager?.getMode();
      if (!mode) return;
      this.applyStyle({
        font: '18px minecraftia',
        textAlign: 'left',
        textBaseline: 'top',
        fillStyle: '#ff0',
      });
      this.ctx.fillText(`MODE: ${mode}`, 12, 12);
    } catch (e) {
      // ignore
    }
  };

  /**
   * Projects a 3D world-space coordinate into 2D HUD canvas pixel space using
   * the active renderManager model/view/projection matrices.
   * @param {number} worldX
   * @param {number} worldY
   * @param {number} worldZ
   * @returns {{ x: number, y: number, behind: boolean }|null}
   */
  projectWorldToScreen = (worldX, worldY, worldZ) => {
    const gl = this.engine?.gl;
    if (!gl?.canvas) return null;
    const res = projectWorldToScreenShared(
      this.engine?.renderManager,
      worldX,
      worldY,
      worldZ,
      gl.canvas.width,
      gl.canvas.height,
      { useModelMat: true }
    );
    if (!res) return null;
    return { x: res.x, y: res.y, behind: res.behind };
  };

  /**
   * Draws height debug overlay showing tile and sprite heights.
   * Call this after rendering the 3D scene to overlay debug info.
   */
  drawHeightDebugOverlay = () => {
    if (!this.engine?.debugHeightOverlay) return;
    try {
      const world = this.engine?.spritz?.world;
      if (!world) return;
      const { ctx } = this;
      if (!this.engine?.renderManager?.camera) return;

      this.applyStyle({
        font: '12px monospace',
        textAlign: 'center',
        textBaseline: 'middle',
        fillStyle: '#0f0',
      });

      // Draw tile heights
      world.zoneList.forEach(zone => {
        if (!zone.loaded || !zone.zoneData?.cells) return;
        const cells = zone.zoneData.cells;
        for (let row = 0; row < cells.length; row++) {
          for (let col = 0; col < cells[row].length; col++) {
            try {
              const tileHeight = zone.getHeight(col + 0.5, row + 0.5);
              const screenPos = this.projectWorldToScreen(col + 0.5, row + 0.5, tileHeight);
              if (screenPos && !screenPos.behind) {
                ctx.fillStyle = '#0ff';
                ctx.fillText(`${tileHeight.toFixed(2)}`, screenPos.x, screenPos.y);
              }
            } catch (e) {
              // ignore projection errors
            }
          }
        }
      });

      // Draw sprite heights
      this.applyStyle({
        font: '14px monospace',
        textAlign: 'center',
        textBaseline: 'bottom',
        fillStyle: '#ff0',
      });
      world.spriteList.forEach(sprite => {
        if (!sprite.pos) return;
        try {
          const screenPos = this.projectWorldToScreen(
            sprite.pos.x,
            sprite.pos.y,
            sprite.pos.z + 0.5
          );
          if (screenPos && !screenPos.behind) {
            ctx.fillStyle = '#ff0';
            ctx.fillText(`${sprite.id}: z=${sprite.pos.z.toFixed(2)}`, screenPos.x, screenPos.y);
          }
        } catch (e) {
          // ignore projection errors
        }
      });

      // Draw object heights
      this.applyStyle({
        font: '14px monospace',
        textAlign: 'center',
        textBaseline: 'bottom',
        fillStyle: '#f0f',
      });
      world.objectList.forEach(obj => {
        if (!obj.pos) return;
        try {
          const screenPos = this.projectWorldToScreen(obj.pos.x, obj.pos.y, obj.pos.z + 0.5);
          if (screenPos && !screenPos.behind) {
            ctx.fillStyle = '#f0f';
            ctx.fillText(`${obj.id}: z=${obj.pos.z.toFixed(2)}`, screenPos.x, screenPos.y);
          }
        } catch (e) {
          // ignore projection errors
        }
      });
    } catch (e) {
      debugWarn('index', 'drawHeightDebugOverlay error:', e);
    }
  };

  /**
   * Draws 2.5D physics body bounding boxes and trigger volumes when engine.debugHitboxes is true.
   */
  drawHitboxDebugOverlay = () => {
    if (!this.engine?.debugHitboxes) return;
    try {
      const world = this.engine?.spritz?.world;
      const pm = this.engine?.physicsManager;
      if (!world || !this.engine?.renderManager?.camera || !this.engine?.gl) return;
      const { ctx } = this;
      const project = (wx, wy, wz) => {
        const p = this.projectWorldToScreen(wx, wy, wz);
        return p && !p.behind ? p : null;
      };

      const drawFootprint = (x, y, z, hw, hd, color, label) => {
        const corners = [
          project(x - hw, y - hd, z),
          project(x + hw, y - hd, z),
          project(x + hw, y + hd, z),
          project(x - hw, y + hd, z),
        ];
        if (corners.some(c => !c)) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(corners[0].x, corners[0].y);
        for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
        ctx.closePath();
        ctx.stroke();
        if (label) {
          ctx.font = '11px monospace';
          ctx.fillStyle = color;
          ctx.textAlign = 'center';
          ctx.fillText(label, (corners[0].x + corners[2].x) * 0.5, corners[0].y - 4);
        }
        ctx.restore();
      };

      (pm?.bodies || []).forEach(b => {
        if (!b?.pos) return;
        drawFootprint(
          b.pos.x,
          b.pos.y,
          b.pos.z || 0,
          b.halfWidth ?? 0.4,
          b.halfDepth ?? 0.4,
          '#22d3ee',
          b.id
        );
      });
      (pm?.triggerVolumes ? Array.from(pm.triggerVolumes.values()) : []).forEach(tv => {
        if (!tv?.pos) return;
        drawFootprint(
          tv.pos.x,
          tv.pos.y,
          tv.pos.z || 0,
          tv.halfWidth ?? 0.5,
          tv.halfDepth ?? 0.5,
          '#facc15',
          tv.id
        );
      });
      (world.spriteList || []).forEach(s => {
        if (!s?.pos) return;
        drawFootprint(s.pos.x + 0.5, s.pos.y + 0.5, s.pos.z || 0, 0.35, 0.35, '#4ade80', s.id);
      });
    } catch (e) {
      debugWarn('index', 'drawHitboxDebugOverlay error:', e);
    }
  };

  /**
   * Draws the backdrop and cutouts for cutscenes.
   */
  drawCutsceneElements = () => {
    const ctx = this.ctx || this.engine?.ctx;
    if (!ctx?.canvas) return;
    const canvasWidth = ctx.canvas.width;
    const canvasHeight = ctx.canvas.height;

    // Draw backdrop if set
    if (this.backdropImage) {
      ctx.drawImage(this.backdropImage, 0, 0, canvasWidth, canvasHeight);
    }

    // Draw cutouts
    this.cutoutImages.forEach(({ image, position }) => {
      if (image) {
        const x = position === 'left' ? 50 : canvasWidth - 250;
        const y = canvasHeight / 2 - 100;
        const width = 200;
        const height = 200;
        if (position === 'right') {
          // Mirror for right side
          ctx.save();
          ctx.scale(-1, 1);
          ctx.drawImage(image, -x - width, y, width, height);
          ctx.restore();
        } else {
          ctx.drawImage(image, x, y, width, height);
        }
      }
    });
  };

  /**
   * Creates a scrolling textbox for dialogue.
   * Caches the textbox to allow typewriter effect to progress across frames.
   * @param {string} text - The text to display.
   * @param {boolean} [scrolling=false] - Whether to enable scrolling.
   * @param {Object} [options={}] - Additional options for the textbox.
   * @returns {TextScrollBox|null} The created textbox instance.
   */
  scrollText = (text, scrolling = false, options = {}) => {
    const ctx = this.engine?.ctx || this.ctx;
    if (!ctx?.canvas) return null;
    // Draw cutscene elements first (backdrop and cutouts)
    this.drawCutsceneElements();

    // Cache the textbox - only create new if text changes.
    // When options.typewriterEnabled === false (e.g. PxcPlayer incremental typing),
    // reuse the existing box and update its text in place without restarting typewriter.
    const cacheKey =
      options.typewriterEnabled === false
        ? 'pxc:' + JSON.stringify({ ...options, text: undefined })
        : text + JSON.stringify(options);
    if (!this._cachedTextbox || this._cachedTextboxKey !== cacheKey) {
      this._cachedTextbox = new TextScrollBox(ctx);
      this._cachedTextbox.init(
        text,
        10,
        (2 * ctx.canvas.height) / 3,
        ctx.canvas.width - 20,
        ctx.canvas.height / 3 - 20,
        options
      );
      this._cachedTextbox.setOptions(options);
      this._cachedTextboxKey = cacheKey;
    } else if (options.typewriterEnabled === false && this._cachedTextbox.text !== text) {
      this._cachedTextbox.text = text || '';
      this._cachedTextbox.typewriterEnabled = false;
      this._cachedTextbox.typewriterComplete = true;
      this._cachedTextbox.dirty = true;
    }

    let txt = this._cachedTextbox;
    if (scrolling) {
      txt.scroll((Math.sin(new Date().getTime() / 3000) + 1) * txt.maxScroll * 0.5); // default oscillate
    }
    txt.render();
    return txt;
  };

  /**
   * Clears the cached textbox (call when dialogue ends).
   */
  clearTextboxCache = () => {
    this._cachedTextbox = null;
    this._cachedTextboxKey = null;
  };

  /**
   * Resets transient HUD state when an engine instance closes or restarts.
   * @param {GLEngine|null} [expectedEngine=null] - Optional engine ownership guard.
   */
  reset = (expectedEngine = null) => {
    if (expectedEngine && this.engine && this.engine !== expectedEngine) return;
    this.activeElements?.clear?.();
    this.backdropImage = null;
    this.cutoutImages = [];
    this.clearTextboxCache();
    if (this.damagePopups) {
      if (typeof this.damagePopups.clear === 'function') {
        this.damagePopups.clear();
      } else if (Array.isArray(this.damagePopups.popups)) {
        this.damagePopups.popups = [];
      }
    }
    if (this.inventoryUI) {
      if (typeof this.inventoryUI.hide === 'function') {
        this.inventoryUI.hide();
      } else if ('visible' in this.inventoryUI) {
        this.inventoryUI.visible = false;
      }
    }
    try {
      if (this.ctx && this.ctx.canvas) {
        this.ctx.clearRect(0, 0, this.ctx.canvas.width, this.ctx.canvas.height);
      }
    } catch {
      // ignore if canvas context is unavailable
    }
  };

  /**
   * Sets a greeting text in the engine store.
   * @param {string} text - The greeting text to set.
   */
  setGreeting(text) {
    debug('Hud', 'Setting GREETING:', text);
    if (this.engine?.store?.set) {
      this.engine.store.set('greeting', text);
    }
  }
}
