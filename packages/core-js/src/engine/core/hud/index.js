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

import InventoryUI from './InventoryUI.js';
import DamagePopupManager from './DamagePopupManager.js';
import { debug } from '@Engine/utils/debug-logger.js';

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
   * @returns {Hud} The singleton instance.
   */
  constructor(engine) {
    if (!Hud._instance) {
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
      Hud._instance = this;
    } else if (engine) {
      // Singleton reuse: re-point at the live engine so the HUD never draws
      // with a stale 2D context (StrictMode remounts, isolated players).
      Hud._instance.engine = engine;
      if (Hud._instance.inventoryUI) Hud._instance.inventoryUI.engine = engine;
      if (Hud._instance.damagePopups) Hud._instance.damagePopups.engine = engine;
    }
    return Hud._instance;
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
        console.warn(`Error rendering HUD element ${id}:`, e);
      }
    }
    if (this.damagePopups && this.ctx) {
      this.damagePopups.render(this.ctx, this.engine?.timer?.deltaTime ?? 16.67);
    }
    this.renderActiveMenu();
  };

  /**
   * Renders the active data-driven menu managed by `engine.menuManager` (if open).
   */
  renderActiveMenu = () => {
    const active = this.engine?.menuManager?.getActive?.();
    const ctx = this.ctx;
    if (!active || !ctx) return;
    const theme = this.engine?.spritz?.manifest?.theme || this.engine?.manifest?.theme || {};
    const panelBg = theme.panelBg || 'rgba(12, 16, 28, 0.92)';
    const panelBorder = theme.panelBorder || theme.accentColor || theme.accent || '#4ecdc4';
    const accent = theme.accentColor || theme.accent || '#4ecdc4';
    const textColor = theme.textColor || theme.text || '#ffffff';
    const textMuted = theme.mutedTextColor || theme.textMuted || '#c0c4d4';
    const fontFamily = theme.fontFamily || 'Inter, system-ui, sans-serif';
    const titleFont = theme.titleFontFamily || theme.titleFont || fontFamily;
    const cursorSymbol = theme.cursorSymbol || '▸';
    const selectionBg = theme.selectionBg || 'rgba(78, 205, 196, 0.2)';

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
   * Draws a button
   * @param {string} text
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   * @param {*} colours
   */
  drawButton = (text, x, y, w, h, colours) => {
    const { ctx } = this;

    // Apply HUD style with crisp system/monospace fallback
    this.applyStyle({
      font: "bold 18px 'invasion2000', 'JetBrains Mono', ui-monospace, system-ui, sans-serif",
      textAlign: 'center',
      textBaseline: 'middle',
      fillStyle: colours?.background || '#333',
      globalAlpha: 1.0,
    });

    // Draw the button background
    ctx.fillStyle = colours.background;
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.fill();

    // Light gradient effect on top of the button
    let grad = ctx.createLinearGradient(x, y, x, y + h / 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.3)');
    ctx.fillStyle = grad;
    ctx.globalAlpha = 0.7;
    ctx.fillRect(x, y, w, h / 2);

    // Draw the button text
    ctx.globalAlpha = 1.0;
    ctx.fillStyle = colours?.text || '#ffffff';
    ctx.fillText(text, x + w / 2, y + h / 2);

    // Add hover effect
    ctx.beginPath();
    ctx.strokeStyle = '#fff';
    ctx.rect(x, y, w, h);
    ctx.stroke();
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
   * @param {string} [styleConfig.font='20px invasion2000'] - Font style.
   * @param {string} [styleConfig.textAlign='center'] - Text alignment.
   * @param {string} [styleConfig.textBaseline='middle'] - Text baseline.
   * @param {string} [styleConfig.fillStyle='#ffffff'] - Fill color.
   * @param {number} [styleConfig.globalAlpha=1.0] - Global alpha.
   */
  applyStyle = styleConfig => {
    // Apply style to the context
    const defaultStyle = {
      font: '20px invasion2000',
      textAlign: 'center',
      textBaseline: 'middle',
      fillStyle: '#ffffff',
      globalAlpha: 1.0,
    };

    Object.assign(this.ctx, defaultStyle, styleConfig);
  };

  /**
   * Writes text to the HUD.
   * @param {string} text - The text to write.
   * @param {number} x - The x position.
   * @param {number} y - The y position.
   * @param {string|null} [src=null] - Optional image source for portrait.
   */
  writeText = (text, x, y, src = null) => {
    // Apply style
    this.applyStyle({
      font: '24px invasion2000',
      textAlign: 'center',
      textBaseline: 'middle',
      fillStyle: '#ffffff',
    });

    if (src) {
      // Draw portrait if set
      this.ctx.drawImage(
        src,
        x ?? this.ctx.canvas.clientWidth / 2,
        y ?? this.ctx.canvas.clientHeight / 2,
        76,
        76
      );
      this.ctx.fillText(
        text,
        x ?? this.ctx.canvas.clientWidth / 2 + 80,
        y ?? this.ctx.canvas.clientHeight / 2
      );
    } else {
      this.ctx.fillText(
        text,
        x ?? this.ctx.canvas.clientWidth / 2,
        y ?? this.ctx.canvas.clientHeight / 2
      );
    }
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
        font: '18px invasion2000',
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
   * Draws height debug overlay showing tile and sprite heights.
   * Call this after rendering the 3D scene to overlay debug info.
   */
  drawHeightDebugOverlay = () => {
    if (!this.engine?.debugHeightOverlay) return;
    try {
      const world = this.engine?.spritz?.world;
      if (!world) return;
      const { ctx } = this;
      const camera = this.engine?.renderManager?.camera;
      if (!camera) return;

      // Helper to project world position to screen
      const projectToScreen = (worldX, worldY, worldZ) => {
        const gl = this.engine.gl;
        const rm = this.engine.renderManager;
        const modelMat = rm.uModelMat;
        const viewMat = camera.uViewMat;
        const projMat = rm.uProjMat;

        // Transform: world -> clip -> NDC -> screen
        const vec4 = [worldX, worldY, worldZ, 1.0];
        // model * vec
        let x =
          modelMat[0] * vec4[0] + modelMat[4] * vec4[1] + modelMat[8] * vec4[2] + modelMat[12];
        let y =
          modelMat[1] * vec4[0] + modelMat[5] * vec4[1] + modelMat[9] * vec4[2] + modelMat[13];
        let z =
          modelMat[2] * vec4[0] + modelMat[6] * vec4[1] + modelMat[10] * vec4[2] + modelMat[14];
        let w =
          modelMat[3] * vec4[0] + modelMat[7] * vec4[1] + modelMat[11] * vec4[2] + modelMat[15];
        // view * (model * vec)
        const vx = viewMat[0] * x + viewMat[4] * y + viewMat[8] * z + viewMat[12] * w;
        const vy = viewMat[1] * x + viewMat[5] * y + viewMat[9] * z + viewMat[13] * w;
        const vz = viewMat[2] * x + viewMat[6] * y + viewMat[10] * z + viewMat[14] * w;
        const vw = viewMat[3] * x + viewMat[7] * y + viewMat[11] * z + viewMat[15] * w;
        // proj * (view * model * vec)
        const px = projMat[0] * vx + projMat[4] * vy + projMat[8] * vz + projMat[12] * vw;
        const py = projMat[1] * vx + projMat[5] * vy + projMat[9] * vz + projMat[13] * vw;
        const pw = projMat[3] * vx + projMat[7] * vy + projMat[11] * vz + projMat[15] * vw;
        // NDC
        if (Math.abs(pw) < 0.0001) return null; // behind camera or at infinity
        const ndcX = px / pw;
        const ndcY = py / pw;
        // screen
        const screenX = (ndcX * 0.5 + 0.5) * gl.canvas.width;
        const screenY = (1.0 - (ndcY * 0.5 + 0.5)) * gl.canvas.height;
        return { x: screenX, y: screenY, behind: pw < 0 };
      };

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
              const screenPos = projectToScreen(col + 0.5, row + 0.5, tileHeight);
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
          const screenPos = projectToScreen(sprite.pos.x, sprite.pos.y, sprite.pos.z + 0.5);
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
          const screenPos = projectToScreen(obj.pos.x, obj.pos.y, obj.pos.z + 0.5);
          if (screenPos && !screenPos.behind) {
            ctx.fillStyle = '#f0f';
            ctx.fillText(`${obj.id}: z=${obj.pos.z.toFixed(2)}`, screenPos.x, screenPos.y);
          }
        } catch (e) {
          // ignore projection errors
        }
      });
    } catch (e) {
      console.warn('drawHeightDebugOverlay error:', e);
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
      const rm = this.engine?.renderManager;
      const camera = rm?.camera;
      const gl = this.engine?.gl;
      if (!world || !camera || !gl) return;
      const { ctx } = this;
      const modelMat = rm.uModelMat;
      const viewMat = camera.uViewMat;
      const projMat = rm.uProjMat;

      const project = (wx, wy, wz) => {
        const x = modelMat[0] * wx + modelMat[4] * wy + modelMat[8] * wz + modelMat[12];
        const y = modelMat[1] * wx + modelMat[5] * wy + modelMat[9] * wz + modelMat[13];
        const z = modelMat[2] * wx + modelMat[6] * wy + modelMat[10] * wz + modelMat[14];
        const w = modelMat[3] * wx + modelMat[7] * wy + modelMat[11] * wz + modelMat[15];
        const vx = viewMat[0] * x + viewMat[4] * y + viewMat[8] * z + viewMat[12] * w;
        const vy = viewMat[1] * x + viewMat[5] * y + viewMat[9] * z + viewMat[13] * w;
        const vz = viewMat[2] * x + viewMat[6] * y + viewMat[10] * z + viewMat[14] * w;
        const vw = viewMat[3] * x + viewMat[7] * y + viewMat[11] * z + viewMat[15] * w;
        const px = projMat[0] * vx + projMat[4] * vy + projMat[8] * vz + projMat[12] * vw;
        const py = projMat[1] * vx + projMat[5] * vy + projMat[9] * vz + projMat[13] * vw;
        const pw = projMat[3] * vx + projMat[7] * vy + projMat[11] * vz + projMat[15] * vw;
        if (Math.abs(pw) < 0.0001 || pw < 0) return null;
        return {
          x: ((px / pw) * 0.5 + 0.5) * gl.canvas.width,
          y: (1.0 - ((py / pw) * 0.5 + 0.5)) * gl.canvas.height,
        };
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
      console.warn('drawHitboxDebugOverlay error:', e);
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
   * @returns {textScrollBox|null} The created textbox instance.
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
      this._cachedTextbox = new textScrollBox(ctx);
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
   * Sets a greeting text.
   * @param {string} text - The greeting text to set.
   */
  setGreeting(text) {
    debug('Hud', 'Setting GREETING:', text);
    // Store greeting in globalStore if available
    if (this.engine.globalStore) {
      this.engine.globalStore.greeting = text;
    } else {
      console.warn('globalStore is not available to set greeting.');
    }
  }
}

/**
 * textScrollBox - A scrolling text box UI for dialogue.
 * Features: typewriter effect, animated borders, gradient backgrounds, speaker names.
 * Courtesy of https://stackoverflow.com/questions/44488996/create-a-scrollable-text-inside-canvas
 */
export class textScrollBox {
  /**
   * Creates an instance of textScrollBox.
   * @param {CanvasRenderingContext2D} ctx - The canvas context.
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.dirty = true; // indicates that variouse setting need update
    this.scrollY = 0;
    this.fontSize = 20;
    this.font = "'minecraftia', 'JetBrains Mono', ui-monospace, 'SF Mono', monospace";
    this.align = 'left';
    this.background = 'rgba(20, 30, 50, 0.92)';
    this.border = {
      lineWidth: 3,
      style: '#7dd3fc',
      corner: 'round',
      glow: true,
    };
    this.scrollBox = {
      width: 6,
      background: 'rgba(100, 150, 200, 0.3)',
      color: '#7dd3fc',
    };
    this.fontStyle = '#ffffff';
    this.lines = [];
    this.x = 0;
    this.y = 0;
    // Typewriter effect settings
    this.typewriterEnabled = true;
    this.typewriterSpeed = 30; // ms per character
    this.typewriterIndex = 0;
    this.typewriterStartTime = 0;
    this.typewriterComplete = false;
    this.totalChars = 0;
    // Speaker name
    this.speaker = null;
    this.speakerColor = '#7dd3fc';
    // Animation
    this.animationTime = 0;
  }

  /**
   * Initializes the textbox.
   * @param {string} text - The text to display.
   * @param {number} x - The x position.
   * @param {number} y - The y position.
   * @param {number} width - The width.
   * @param {number} height - The height.
   * @param {Object} [options={}] - Additional options.
   */
  init = (text, x, y, width, height, options = {}) => {
    this.text = text || '';
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.portrait = options.portrait ?? null;
    this.speaker = options.speaker ?? null;
    this.typewriterStartTime = Date.now();
    this.typewriterIndex = 0;
    this.typewriterComplete = false;
    this.totalChars = 0;
    this.lines = [];
    this.dirty = true; // Force re-fitting text
    this.setOptions(options);
    this.cleanit();
  };

  /**
   * Cleans and formats the text.
   * @param {boolean} [dontFitText=false] - Whether to skip fitting text.
   */
  cleanit = dontFitText => {
    if (this.dirty) {
      this.setFont();
      this.getTextPos();
      this.dirty = false;
      if (!dontFitText) {
        this.fitText();
      }
    }
  };

  /**
   * Applies options to the textbox.
   * @param {Object} options - The options to apply.
   */
  setOptions = options => {
    Object.keys(this).forEach(key => {
      if (options[key] !== undefined) {
        this[key] = options[key];
        this.dirty = true;
      }
    });
  };

  /**
   * Applies the font settings.
   */
  setFont = () => {
    this.fontStr = this.fontSize + 'px ' + this.font;
    this.textHeight = this.fontSize + Math.ceil(this.fontSize * 0.25);
  };

  /**
   * Gets the text position.
   */
  getTextPos = () => {
    if (this.align === 'left') {
      this.textPos = 8;
    } else if (this.align === 'right') {
      this.textPos = Math.floor(this.width - this.scrollBox.width - this.fontSize / 4);
    } else {
      this.textPos = Math.floor((this.width - -this.scrollBox.width) / 2);
    }
  };

  /**
   * Fits the text to the textbox.
   */
  fitText = () => {
    let { ctx } = this;
    this.cleanit(true); // MUST PASS TRUE or will recurse to call stack overflow
    ctx.font = this.fontStr;
    ctx.textAlign = this.align;
    ctx.textBaseline = 'top';
    let words = this.text.split(' ');
    this.lines.length = 0;
    let line = '';
    let space = '';
    const maxWidth = this.width - this.scrollBox.width - 16 - (this.portrait ? 84 : 0);
    while (words.length > 0) {
      let word = words.shift();
      let width = ctx.measureText(line + space + word).width;
      if (width < maxWidth) {
        line += space + word;
        space = ' ';
      } else {
        if (space === '') {
          // if one word too big put it in anyways
          line += word;
        } else {
          words.unshift(word);
        }
        this.lines.push(line);
        space = '';
        line = '';
      }
    }
    if (line !== '') {
      this.lines.push(line);
    }
    this.maxScroll = (this.lines.length + 0.5) * this.textHeight - this.height;
    // Calculate total character count for typewriter
    this.totalChars = this.lines.reduce((sum, line) => sum + line.length, 0);
  };

  /**
   * Draws the textbox border with optional glow effect.
   * @param {boolean} [portrait=false] - Whether to include portrait space.
   */
  drawBorder = (portrait = false) => {
    let { ctx } = this;
    let bw = this.border.lineWidth / 2;
    ctx.lineJoin = this.border.corner;
    ctx.lineWidth = this.border.lineWidth;

    const boxX = portrait ? this.x + 84 : this.x;
    const boxWidth = portrait ? this.width - 84 : this.width;

    // Animated glow effect
    if (this.border.glow) {
      const time = Date.now() * 0.003;
      ctx.shadowColor = this.border.style;
      ctx.shadowBlur = 10 + Math.sin(time * 2) * 3;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    }

    ctx.strokeStyle = this.border.style;
    ctx.strokeRect(boxX - bw, this.y - bw, boxWidth + 2 * bw, this.height + 2 * bw);

    // Reset shadow
    ctx.shadowBlur = 0;
  };

  /**
   * Draws the scrollbar on the side.
   */
  drawScrollBox = () => {
    let { ctx } = this;
    let scale = this.height / (this.lines.length * this.textHeight);
    ctx.fillStyle = this.scrollBox.background;
    ctx.fillRect(
      this.x + this.width - this.scrollBox.width,
      this.y,
      this.scrollBox.width,
      this.height
    );
    ctx.fillStyle = this.scrollBox.color;
    let barsize = this.height * scale;
    if (barsize > this.height) {
      barsize = this.height;
    }
    // Rounded scrollbar
    const barY = this.y - this.scrollY * scale;
    const barX = this.x + this.width - this.scrollBox.width;
    ctx.beginPath();
    ctx.roundRect(barX, barY, this.scrollBox.width, barsize, 3);
    ctx.fill();
  };

  /**
   * Draws the portrait with a decorative frame.
   */
  drawPortrait = () => {
    let { ctx } = this;
    // Draw portrait frame
    ctx.strokeStyle = this.border.style;
    ctx.lineWidth = 2;
    ctx.strokeRect(this.x - 2, this.y + 36, 80, 80);
    // Draw portrait
    ctx.drawImage(this.portrait.image, this.x, this.y + 38, 76, 76);
  };

  /**
   * Draws the speaker name above the dialogue box.
   */
  drawSpeakerName = () => {
    if (!this.speaker) return;
    let { ctx } = this;
    ctx.save(); // Save context state

    const nameX = this.portrait ? this.x + 90 : this.x + 10;
    const nameY = this.y - 28;

    // Draw name background pill
    ctx.font = 'bold 18px ' + this.font;
    const nameWidth = ctx.measureText(this.speaker).width + 20;

    ctx.fillStyle = 'rgba(20, 30, 50, 0.95)';
    ctx.beginPath();
    ctx.roundRect(nameX - 10, nameY - 6, nameWidth, 26, 6);
    ctx.fill();

    ctx.strokeStyle = this.speakerColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Draw name text
    ctx.fillStyle = this.speakerColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(this.speaker, nameX, nameY);

    ctx.restore(); // Restore context state
  };

  /**
   * Scrolls to a position.
   * @param {number} pos - The scroll position.
   */
  scroll = pos => {
    this.cleanit();
    this.scrollY = -pos;
    if (this.scrollY > 0) {
      this.scrollY = 0;
    } else if (this.scrollY < -this.maxScroll) {
      this.scrollY = -this.maxScroll;
    }
  };

  /**
   * Scrolls by lines.
   * @param {number} x - The number of lines to scroll.
   */
  scrollLines = x => {
    this.cleanit();
    this.scrollY = -this.textHeight * x;
    if (this.scrollY > 0) {
      this.scrollY = 0;
    } else if (this.scrollY < -this.maxScroll) {
      this.scrollY = -this.maxScroll;
    }
  };

  /**
   * Skips the typewriter effect and shows all text immediately.
   */
  skipTypewriter = () => {
    this.typewriterComplete = true;
    this.typewriterIndex = this.totalChars || 0;
  };

  /**
   * Checks if typewriter animation is complete.
   * @returns {boolean} True if complete.
   */
  isTypewriterComplete = () => {
    return this.typewriterComplete || !this.typewriterEnabled;
  };

  /**
   * Renders the textbox with typewriter effect.
   */
  render = () => {
    let { ctx } = this;
    this.cleanit();
    ctx.font = this.fontStr;
    ctx.textAlign = this.align;
    ctx.textBaseline = 'top';

    // Draw speaker name if present
    if (this.speaker) {
      this.drawSpeakerName();
    }

    if (this.portrait) {
      this.drawBorder(true);
      this.drawPortrait();
      ctx.save(); // need this to reset the clip area
      ctx.fillStyle = this.background;
      ctx.fillRect(this.x + 84, this.y, this.width - 84, this.height);
    } else {
      this.drawBorder();
      ctx.save(); // need this to reset the clip area
      ctx.fillStyle = this.background;
      ctx.fillRect(this.x, this.y, this.width, this.height);
    }
    this.drawScrollBox();

    // Important text does not like being place at fractions of a pixel
    if (this.portrait) {
      ctx.beginPath();
      ctx.rect(this.x + 84, this.y, this.width - this.scrollBox.width - 84, this.height);
      ctx.clip();
      ctx.setTransform?.(1, 0, 0, 1, this.x + 84, Math.floor(this.y + this.scrollY));
    } else {
      ctx.beginPath();
      ctx.rect(this.x, this.y, this.width - this.scrollBox.width, this.height);
      ctx.clip();
      ctx.setTransform?.(1, 0, 0, 1, this.x, Math.floor(this.y + this.scrollY));
    }

    ctx.fillStyle = this.fontStyle;

    // Typewriter effect: calculate how many chars to show based on time
    if (this.typewriterEnabled && !this.typewriterComplete) {
      const elapsed = Date.now() - this.typewriterStartTime;
      const charsToShow = Math.floor(elapsed / this.typewriterSpeed);

      if (charsToShow >= this.totalChars) {
        this.typewriterComplete = true;
      }

      // Draw text with typewriter effect
      let charCount = 0;
      for (let i = 0; i < this.lines.length; i++) {
        const line = this.lines[i];
        const lineStart = charCount;
        const lineEnd = charCount + line.length;

        if (charsToShow <= lineStart) {
          // Haven't reached this line yet - don't draw
          break;
        } else if (charsToShow >= lineEnd) {
          // Show entire line
          ctx.fillText(line, this.textPos, Math.floor(i * this.textHeight) + 2);
        } else {
          // Partial line - typewriter effect
          const visibleChars = charsToShow - lineStart;
          const visibleText = line.substring(0, visibleChars);
          ctx.fillText(visibleText, this.textPos, Math.floor(i * this.textHeight) + 2);

          // Draw cursor
          const cursorX = this.textPos + ctx.measureText(visibleText).width;
          const cursorY = Math.floor(i * this.textHeight) + 2;
          ctx.fillStyle = this.speakerColor || '#7dd3fc';
          ctx.fillRect(cursorX + 2, cursorY, 2, this.fontSize);
          ctx.fillStyle = this.fontStyle;
        }
        charCount = lineEnd + 1; // +1 for space between lines
      }
    } else {
      // No typewriter - show all text immediately
      for (let i = 0; i < this.lines.length; i++) {
        ctx.fillText(this.lines[i], this.textPos, Math.floor(i * this.textHeight) + 2);
      }
    }

    ctx.restore(); // remove the clipping
  };
}
