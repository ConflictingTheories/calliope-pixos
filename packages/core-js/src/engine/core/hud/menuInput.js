/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Normalizes mouse, touch, and pre-normalized WebGLView pointer events into
 * canvas-space `{ x, y, identifier }` touch records.
 * @param {any} e - Pointer, mouse, or touch event.
 * @param {HTMLCanvasElement|null|undefined} canvas - Target canvas for coordinate scaling.
 * @returns {Array<{ x: number, y: number, identifier: string|number }>}
 */
export function normalizeCanvasTouches(e, canvas) {
  if (e.canvasX !== undefined && e.canvasY !== undefined) {
    return [{ x: e.canvasX, y: e.canvasY, identifier: 'normalized' }];
  }

  const toCanvasCoords = (clientX, clientY) => {
    if (!canvas) return { x: clientX, y: clientY };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  if (e.touches && e.touches.length > 0) {
    return Array.from(e.touches).map(t => {
      const coords = toCanvasCoords(t.clientX, t.clientY);
      return { x: coords.x, y: coords.y, identifier: t.identifier };
    });
  }
  if (e.changedTouches && e.changedTouches.length > 0) {
    return Array.from(e.changedTouches).map(t => {
      const coords = toCanvasCoords(t.clientX, t.clientY);
      return { x: coords.x, y: coords.y, identifier: t.identifier };
    });
  }
  if (e.clientX !== undefined && e.clientY !== undefined) {
    const coords = toCanvasCoords(e.clientX, e.clientY);
    return [{ x: coords.x, y: coords.y, identifier: 'mouse' }];
  }
  if (e.touches) {
    return e.touches;
  }
  return [];
}

/**
 * Creates shared touch & mouse listener maps for interactive HUD menus and prompts.
 * @param {Record<string, any>} owner - Menu or prompt action instance.
 * @returns {Record<string, (e: any) => void>}
 */
export function createMenuPointerListeners(owner) {
  const touchstart = e => {
    const touches = normalizeCanvasTouches(e, owner.engine?.canvas);
    owner.isTouched = true;
    owner.touches = touches;
    if (owner.isTouched && owner.touches.length > 0 && owner.lastKey + 100 < performance.now()) {
      const { x, y } = owner.touches[0];
      owner.activeMenus
        .filter(key => {
          const w = owner.menuDict[key];
          return Boolean(w && x < w.x + w.w && x > w.x && y < w.y + w.h && y > w.y);
        })
        .forEach(key => {
          const w = owner.menuDict[key];
          if (w.trigger) w.trigger(owner);
          if (w.children) {
            owner.activeMenus = w.children;
          }
        });
    }
  };
  const touchmove = e => {
    owner.touches = normalizeCanvasTouches(e, owner.engine?.canvas);
  };
  const touchend = e => {
    owner.isTouched = false;
    owner.touches = normalizeCanvasTouches(e, owner.engine?.canvas);
  };
  return {
    touchstart,
    touchmove,
    touchend,
    mousedown: touchstart,
    mousemove: touchmove,
    mouseup: touchend,
  };
}
