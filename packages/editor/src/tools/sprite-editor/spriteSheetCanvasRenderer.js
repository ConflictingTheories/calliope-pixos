/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Renders the DPR-aware viewport-sized spritesheet canvas with grid, origin marker,
 * frame rectangles, hover highlight, and screen-space frame number badges.
 */
export function renderSpriteSheetCanvas({
  canvas,
  wrap,
  spriteData,
  image,
  camera,
  sheet,
  tile,
  frameList,
  animOrder,
  selectedFrame,
  hover,
}) {
  if (!canvas || !spriteData) return;

  const w = Math.max(1, wrap?.clientWidth || canvas.clientWidth || 400);
  const h = Math.max(1, wrap?.clientHeight || canvas.clientHeight || 240);
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const backingW = Math.round(w * dpr);
  const backingH = Math.round(h * dpr);
  if (canvas.width !== backingW) canvas.width = backingW;
  if (canvas.height !== backingH) canvas.height = backingH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.translate(camera.x, camera.y);
  ctx.scale(camera.zoom, camera.zoom);

  // Sheet backdrop & border
  ctx.fillStyle = 'rgba(12, 16, 28, 0.45)';
  ctx.fillRect(0, 0, sheet[0], sheet[1]);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1 / camera.zoom;
  ctx.strokeRect(0, 0, sheet[0], sheet[1]);

  if (image) ctx.drawImage(image, 0, 0);

  // Cell grid
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1 / camera.zoom;
  for (let x = 0; x <= sheet[0]; x += tile[0]) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, sheet[1]);
    ctx.stroke();
  }
  for (let y = 0; y <= sheet[1]; y += tile[1]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(sheet[0], y);
    ctx.stroke();
  }

  // Origin marker
  ctx.strokeStyle = 'rgba(54,206,240,0.9)';
  ctx.lineWidth = 2 / camera.zoom;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(tile[0] * 0.6, 0);
  ctx.moveTo(0, 0);
  ctx.lineTo(0, tile[1] * 0.6);
  ctx.stroke();

  // Frame rectangles: draw unselected first, selected last so active frame is never occluded
  const currentIndex = animOrder[selectedFrame];
  const drawFrameBox = (frame, index, selected) => {
    if (!Array.isArray(frame) || frame.length < 2) return;
    const [x, y] = frame;
    const outOfBounds = x < 0 || y < 0 || x + tile[0] > sheet[0] || y + tile[1] > sheet[1];
    if (selected) {
      ctx.fillStyle = outOfBounds ? 'rgba(239, 68, 68, 0.18)' : 'rgba(54, 206, 240, 0.16)';
      ctx.fillRect(x, y, tile[0], tile[1]);
    }
    ctx.strokeStyle = outOfBounds ? '#ef4444' : selected ? '#36cef0' : 'rgba(82, 214, 141, 0.85)';
    ctx.lineWidth = (selected ? 2.5 : 1) / camera.zoom;
    ctx.strokeRect(x, y, tile[0], tile[1]);
  };

  frameList.forEach((frame, index) => {
    const selected = index === currentIndex || (frameList.length === 1 && selectedFrame === 0);
    if (!selected) drawFrameBox(frame, index, false);
  });
  frameList.forEach((frame, index) => {
    const selected = index === currentIndex || (frameList.length === 1 && selectedFrame === 0);
    if (selected) drawFrameBox(frame, index, true);
  });

  if (hover) {
    ctx.strokeStyle = 'rgba(124,198,255,0.95)';
    ctx.lineWidth = 1.5 / camera.zoom;
    ctx.strokeRect(hover.x, hover.y, tile[0], tile[1]);
  }
  ctx.restore();

  // Draw crisp fixed-size screen-space frame number badges so zoom never balloons labels
  ctx.font = '600 10px Inter, system-ui, sans-serif';
  ctx.textBaseline = 'top';
  frameList.forEach((frame, index) => {
    if (!Array.isArray(frame) || frame.length < 2) return;
    const [x, y] = frame;
    const selected = index === currentIndex || (frameList.length === 1 && selectedFrame === 0);
    const sx = camera.x + x * camera.zoom + 3;
    const sy = camera.y + y * camera.zoom + 3;
    if (sx < -24 || sy < -16 || sx > w + 4 || sy > h + 4) return;
    const label = String(index + 1);
    const twPx = Math.max(12, ctx.measureText(label).width + 6);
    ctx.fillStyle = selected ? '#0c101c' : 'rgba(12, 16, 28, 0.78)';
    ctx.fillRect(sx - 2, sy - 1, twPx, 13);
    ctx.fillStyle = selected ? '#36cef0' : '#f2f5fc';
    ctx.fillText(label, sx + 1, sy + 1);
  });
}
