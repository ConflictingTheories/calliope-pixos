/**
 * Normalizes mouse and touch events against a canvas element's CSS display rect
 * and internal buffer dimensions so hit-testing and virtual gamepad controls
 * receive accurate canvas coordinates across WebGLView, mountBundle, and SceneTest.
 *
 * @param {Event} e - Native mouse or touch event
 * @param {HTMLCanvasElement|null} canvas - Target canvas element
 * @returns {object|null} Adjusted event payload or null if canvas has zero dimensions
 */
export function normalizePointerEvent(e, canvas) {
  if (!canvas || typeof canvas.getBoundingClientRect !== 'function') {
    return e;
  }

  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;

  let clientX;
  let clientY;
  if (e.touches && e.touches.length > 0) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else if (e.changedTouches && e.changedTouches.length > 0) {
    clientX = e.changedTouches[0].clientX;
    clientY = e.changedTouches[0].clientY;
  } else {
    clientX = e.clientX;
    clientY = e.clientY;
  }

  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const canvasX = (clientX - rect.left) * scaleX;
  const canvasY = (clientY - rect.top) * scaleY;

  return {
    ...e,
    type: e.type,
    button: e.button,
    buttons: e.buttons,
    ctrlKey: e.ctrlKey,
    shiftKey: e.shiftKey,
    metaKey: e.metaKey,
    altKey: e.altKey,
    preventDefault: () => e.preventDefault?.(),
    stopPropagation: () => e.stopPropagation?.(),
    clientX,
    clientY,
    canvasX,
    canvasY,
    pageX: canvasX + rect.left,
    pageY: canvasY + rect.top,
    _canvasRect: rect,
    _scaleX: scaleX,
    _scaleY: scaleY,
  };
}

export default normalizePointerEvent;
