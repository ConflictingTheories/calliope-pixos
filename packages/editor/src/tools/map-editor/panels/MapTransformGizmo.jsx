/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – In-Scene 3D Transform Gizmo
 * ---------------------------------------------------------------
 * Projects the selected entity's 3D world origin and X/Y/Z axes
 * through the active WebGL camera matrices onto an interactive
 * SVG overlay for direct in-scene Move (W), Rotate (E), and
 * Scale (R) manipulation with grid/free snapping.
 */

import { useState, useRef, useEffect, useCallback } from 'react';

function multiplyMat4Vec4(m, v) {
  return [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12] * v[3],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13] * v[3],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14] * v[3],
    m[3] * v[0] + m[7] * v[1] + m[11] * v[2] + m[15] * v[3],
  ];
}

function projectWorldToScreen(worldPos, viewMatrix, projMatrix, width, height) {
  if (!viewMatrix || !projMatrix || width <= 0 || height <= 0) return null;
  const viewPt = multiplyMat4Vec4(viewMatrix, [worldPos[0], worldPos[1], worldPos[2], 1]);
  const clip = multiplyMat4Vec4(projMatrix, viewPt);
  if (Math.abs(clip[3]) < 1e-5 || clip[3] < 0) return null;
  const ndcX = clip[0] / clip[3];
  const ndcY = clip[1] / clip[3];
  return {
    x: (ndcX + 1) * 0.5 * width,
    y: (1 - ndcY) * 0.5 * height,
  };
}

/**
 * Interactive 3D Transform Gizmo overlay for the Map Editor viewport.
 */
export function MapTransformGizmo({
  entity,
  entityKind,
  gizmoMode = 'translate',
  onChangeGizmoMode,
  cameraStateRef,
  onTransformChange,
  onTransformCommit,
}) {
  const svgRef = useRef(null);
  const [proj, setProj] = useState(null);
  const [activeAxis, setActiveAxis] = useState(null);
  const [readout, setReadout] = useState(null);
  const dragRef = useRef(null);

  const pos = Array.isArray(entity?.pos) ? entity.pos : null;
  const canRotate = entityKind === 'objects';
  const canScale = entityKind === 'objects';

  // Continuously project the selected entity's 3D world center & axes into screen space.
  // Cache SVG size via ResizeObserver & fingerprint camera/pos to eliminate idle 60Hz layout reflows.
  useEffect(() => {
    if (!entity || !pos) {
      setProj(null);
      return undefined;
    }
    let rafId = 0;
    let cachedW = 0;
    let cachedH = 0;
    let lastFingerprint = '';
    const svgEl = svgRef.current;

    const updateSize = () => {
      if (!svgEl) return;
      const rect = svgEl.getBoundingClientRect();
      cachedW = rect.width;
      cachedH = rect.height;
    };
    updateSize();

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined' && svgEl) {
      resizeObserver = new ResizeObserver(entries => {
        const cr = entries[0]?.contentRect;
        if (cr) {
          cachedW = cr.width;
          cachedH = cr.height;
        } else {
          updateSize();
        }
      });
      resizeObserver.observe(svgEl);
    }

    const tick = () => {
      const cam = cameraStateRef?.current;
      const vm = cam?.viewMatrix;
      const pm = cam?.projectionMatrix;
      if (vm && pm && cachedW > 0 && cachedH > 0) {
        const px = pos[0] ?? 0;
        const py = pos[1] ?? 0;
        const pz = pos[2] ?? 0;
        const fp = `${vm[0]}|${vm[4]}|${vm[8]}|${vm[12]}|${vm[13]}|${vm[14]}|${pm[0]}|${pm[5]}|${px}|${py}|${pz}|${cachedW}|${cachedH}`;
        if (fp !== lastFingerprint) {
          lastFingerprint = fp;
          const cx = px + 0.5;
          const cy = py + 0.5;
          const cz = pz + 0.45;
          const origin = projectWorldToScreen([cx, cy, cz], vm, pm, cachedW, cachedH);
          const axisLen = 1.15;
          const xEnd = projectWorldToScreen([cx + axisLen, cy, cz], vm, pm, cachedW, cachedH);
          const yEnd = projectWorldToScreen([cx, cy + axisLen, cz], vm, pm, cachedW, cachedH);
          const zEnd = projectWorldToScreen([cx, cy, cz + axisLen], vm, pm, cachedW, cachedH);
          if (origin && xEnd && yEnd && zEnd) {
            setProj(prev => {
              if (
                prev &&
                Math.abs(prev.origin.x - origin.x) < 0.4 &&
                Math.abs(prev.origin.y - origin.y) < 0.4 &&
                Math.abs(prev.xEnd.x - xEnd.x) < 0.4 &&
                Math.abs(prev.zEnd.y - zEnd.y) < 0.4
              ) {
                return prev;
              }
              return { origin, xEnd, yEnd, zEnd };
            });
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
    };
  }, [entity, pos, cameraStateRef]);

  const startDrag = useCallback(
    (axis, event) => {
      if (!entity || !pos || !proj) return;
      event.stopPropagation();
      event.preventDefault();
      const target = event.currentTarget;
      target.setPointerCapture?.(event.pointerId);

      const startRot = Array.isArray(entity.rotation) ? [...entity.rotation] : [0, 0, 0];
      const startScale = Array.isArray(entity.scale)
        ? [...entity.scale]
        : typeof entity.scale === 'number'
          ? [entity.scale, entity.scale, entity.scale]
          : [1, 1, 1];

      const endMap = { x: proj.xEnd, y: proj.yEnd, z: proj.zEnd };
      const endPt = endMap[axis] || proj.xEnd;
      const dx = endPt.x - proj.origin.x;
      const dy = endPt.y - proj.origin.y;
      const pxPerUnit = Math.max(24, Math.hypot(dx, dy));

      dragRef.current = {
        axis,
        mode: gizmoMode,
        captureTarget: target,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startPos: [pos[0] ?? 0, pos[1] ?? 0, pos[2] ?? 0],
        startRot,
        startScale,
        dirX: dx / pxPerUnit,
        dirY: dy / pxPerUnit,
        pxPerUnit,
        xDirX:
          (proj.xEnd.x - proj.origin.x) /
          Math.max(24, Math.hypot(proj.xEnd.x - proj.origin.x, proj.xEnd.y - proj.origin.y)),
        xDirY:
          (proj.xEnd.y - proj.origin.y) /
          Math.max(24, Math.hypot(proj.xEnd.x - proj.origin.x, proj.xEnd.y - proj.origin.y)),
        yDirX:
          (proj.yEnd.x - proj.origin.x) /
          Math.max(24, Math.hypot(proj.yEnd.x - proj.origin.x, proj.yEnd.y - proj.origin.y)),
        yDirY:
          (proj.yEnd.y - proj.origin.y) /
          Math.max(24, Math.hypot(proj.yEnd.x - proj.origin.x, proj.yEnd.y - proj.origin.y)),
        lastPatch: null,
      };
      setActiveAxis(axis);
    },
    [entity, pos, proj, gizmoMode]
  );

  useEffect(() => {
    const onMove = event => {
      const d = dragRef.current;
      if (!d) return;
      const mdx = event.clientX - d.startX;
      const mdy = event.clientY - d.startY;
      const fine = event.shiftKey;

      if (d.mode === 'rotate') {
        const step = fine ? 1 : 15;
        const deltaDeg = Math.round((mdx * 0.75) / step) * step;
        const nextRot = [...d.startRot];
        const axisIdx = d.axis === 'x' ? 0 : d.axis === 'z' ? 2 : 1;
        nextRot[axisIdx] = ((d.startRot[axisIdx] || 0) + deltaDeg + 360) % 360;
        const patch = { rotation: nextRot };
        d.lastPatch = patch;
        setReadout(`Rot ${['X', 'Y', 'Z'][axisIdx]}: ${nextRot[axisIdx]}°`);
        onTransformChange?.(patch);
        return;
      }

      if (d.mode === 'scale') {
        const delta = (mdx - mdy) / 140;
        const snap = fine ? 0.05 : 0.1;
        const factor = Math.max(0.1, Math.round((1 + delta) / snap) * snap);
        const nextScale =
          d.axis === 'all'
            ? d.startScale.map(s => Math.max(0.05, Number((s * factor).toFixed(2))))
            : d.startScale.map((s, i) =>
                i === (d.axis === 'x' ? 0 : d.axis === 'y' ? 1 : 2)
                  ? Math.max(0.05, Number((s * factor).toFixed(2)))
                  : s
              );
        const patch = { scale: nextScale };
        d.lastPatch = patch;
        setReadout(`Scale: ${nextScale.map(v => v.toFixed(2)).join(' × ')}`);
        onTransformChange?.(patch);
        return;
      }

      // Translate mode
      const snap = fine ? 0.1 : 0.5;
      const nextPos = [...d.startPos];
      if (d.axis === 'xy') {
        const deltaX = (mdx * d.xDirX + mdy * d.xDirY) / d.pxPerUnit;
        const deltaY = (mdx * d.yDirX + mdy * d.yDirY) / d.pxPerUnit;
        nextPos[0] = Number((Math.round((d.startPos[0] + deltaX) / snap) * snap).toFixed(2));
        nextPos[1] = Number((Math.round((d.startPos[1] + deltaY) / snap) * snap).toFixed(2));
      } else {
        const projDelta = (mdx * d.dirX + mdy * d.dirY) / d.pxPerUnit;
        const axisIdx = d.axis === 'x' ? 0 : d.axis === 'y' ? 1 : 2;
        nextPos[axisIdx] = Number(
          (Math.round((d.startPos[axisIdx] + projDelta) / snap) * snap).toFixed(2)
        );
      }
      const patch = { pos: nextPos };
      d.lastPatch = patch;
      setReadout(`X ${nextPos[0]} · Y ${nextPos[1]} · Z ${nextPos[2]}`);
      onTransformChange?.(patch);
    };

    const releaseCapture = d => {
      if (d?.captureTarget?.hasPointerCapture?.(d.pointerId)) {
        try {
          d.captureTarget.releasePointerCapture(d.pointerId);
        } catch {
          /* ignore */
        }
      }
    };

    const onUp = () => {
      const d = dragRef.current;
      if (!d) return;
      releaseCapture(d);
      const patch = d.lastPatch;
      dragRef.current = null;
      setActiveAxis(null);
      setReadout(null);
      if (patch) onTransformCommit?.(patch);
    };

    const onCancel = () => {
      const d = dragRef.current;
      if (!d) return;
      releaseCapture(d);
      dragRef.current = null;
      setActiveAxis(null);
      setReadout(null);
      if (d.lastPatch) {
        const revert =
          d.mode === 'rotate'
            ? { rotation: d.startRot }
            : d.mode === 'scale'
              ? { scale: d.startScale }
              : { pos: d.startPos };
        onTransformChange?.(revert);
      }
    };

    const onKeyDown = event => {
      if (event.key === 'Escape' && dragRef.current) {
        event.preventDefault();
        onCancel();
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onCancel);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onCancel);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onTransformChange, onTransformCommit]);

  if (!entity || !pos) return null;

  return (
    <div className="map-gizmo-layer" aria-label="3D transform controls">
      <div className="map-gizmo-pill" role="toolbar" aria-label="In-scene 3D transform mode">
        <button
          type="button"
          className={`map-gizmo-pill__btn${gizmoMode === 'translate' ? ' is-active' : ''}`}
          onClick={() => onChangeGizmoMode?.('translate')}
          title="Move selected entity in 3D (W)"
        >
          Move <kbd>W</kbd>
        </button>
        {canRotate && (
          <button
            type="button"
            className={`map-gizmo-pill__btn${gizmoMode === 'rotate' ? ' is-active' : ''}`}
            onClick={() => onChangeGizmoMode?.('rotate')}
            title="Rotate selected 3D object (E)"
          >
            Rotate <kbd>E</kbd>
          </button>
        )}
        {canScale && (
          <button
            type="button"
            className={`map-gizmo-pill__btn${gizmoMode === 'scale' ? ' is-active' : ''}`}
            onClick={() => onChangeGizmoMode?.('scale')}
            title="Scale selected 3D object (R)"
          >
            Scale <kbd>R</kbd>
          </button>
        )}
        {readout && <span className="map-gizmo-pill__readout">{readout}</span>}
      </div>

      <svg ref={svgRef} className="map-gizmo-svg">
        {proj && gizmoMode === 'translate' && (
          <g>
            {/* XY ground-plane free drag square */}
            <circle
              cx={proj.origin.x}
              cy={proj.origin.y}
              r={11}
              className={`map-gizmo-handle map-gizmo-handle--xy${activeAxis === 'xy' ? ' is-active' : ''}`}
              onPointerDown={e => startDrag('xy', e)}
            >
              <title>Drag XY plane (Hold Shift for fine snap)</title>
            </circle>

            {/* X Axis (Red) */}
            <g className="map-gizmo-axis" onPointerDown={e => startDrag('x', e)}>
              <line
                x1={proj.origin.x}
                y1={proj.origin.y}
                x2={proj.xEnd.x}
                y2={proj.xEnd.y}
                stroke="#ef4444"
                strokeWidth={activeAxis === 'x' ? 4 : 2.6}
                strokeLinecap="round"
              />
              <circle
                cx={proj.xEnd.x}
                cy={proj.xEnd.y}
                r={6}
                fill="#ef4444"
                stroke="#fff"
                strokeWidth={1.5}
              />
              <text
                x={proj.xEnd.x + 9}
                y={proj.xEnd.y + 4}
                className="map-gizmo-label"
                fill="#ef4444"
              >
                X
              </text>
            </g>

            {/* Y Axis (Green) */}
            <g className="map-gizmo-axis" onPointerDown={e => startDrag('y', e)}>
              <line
                x1={proj.origin.x}
                y1={proj.origin.y}
                x2={proj.yEnd.x}
                y2={proj.yEnd.y}
                stroke="#22c55e"
                strokeWidth={activeAxis === 'y' ? 4 : 2.6}
                strokeLinecap="round"
              />
              <circle
                cx={proj.yEnd.x}
                cy={proj.yEnd.y}
                r={6}
                fill="#22c55e"
                stroke="#fff"
                strokeWidth={1.5}
              />
              <text
                x={proj.yEnd.x + 9}
                y={proj.yEnd.y + 4}
                className="map-gizmo-label"
                fill="#22c55e"
              >
                Y
              </text>
            </g>

            {/* Z Elevation Axis (Blue) */}
            <g className="map-gizmo-axis" onPointerDown={e => startDrag('z', e)}>
              <line
                x1={proj.origin.x}
                y1={proj.origin.y}
                x2={proj.zEnd.x}
                y2={proj.zEnd.y}
                stroke="#3b82f6"
                strokeWidth={activeAxis === 'z' ? 4 : 2.6}
                strokeLinecap="round"
              />
              <circle
                cx={proj.zEnd.x}
                cy={proj.zEnd.y}
                r={6}
                fill="#3b82f6"
                stroke="#fff"
                strokeWidth={1.5}
              />
              <text
                x={proj.zEnd.x + 9}
                y={proj.zEnd.y + 4}
                className="map-gizmo-label"
                fill="#3b82f6"
              >
                Z
              </text>
            </g>
          </g>
        )}

        {proj && gizmoMode === 'rotate' && canRotate && (
          <g className="map-gizmo-axis" onPointerDown={e => startDrag('y', e)}>
            <ellipse
              cx={proj.origin.x}
              cy={proj.origin.y}
              rx={38}
              ry={22}
              fill="rgba(0, 200, 240, 0.08)"
              stroke="#00c8f0"
              strokeWidth={activeAxis === 'y' ? 4 : 2.6}
              strokeDasharray="6 3"
            />
            <circle
              cx={proj.origin.x + 38}
              cy={proj.origin.y}
              r={6}
              fill="#ffb82e"
              stroke="#fff"
              strokeWidth={1.5}
            />
            <text
              x={proj.origin.x + 48}
              y={proj.origin.y + 4}
              className="map-gizmo-label"
              fill="#00c8f0"
            >
              ↻ Drag
            </text>
          </g>
        )}

        {proj && gizmoMode === 'scale' && canScale && (
          <g className="map-gizmo-axis" onPointerDown={e => startDrag('all', e)}>
            <rect
              x={proj.origin.x - 12}
              y={proj.origin.y - 12}
              width={24}
              height={24}
              rx={5}
              fill="rgba(255, 184, 46, 0.2)"
              stroke="#ffb82e"
              strokeWidth={activeAxis === 'all' ? 3.5 : 2.4}
            />
            <text
              x={proj.origin.x + 18}
              y={proj.origin.y + 4}
              className="map-gizmo-label"
              fill="#ffb82e"
            >
              ⤢ Scale
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

export default MapTransformGizmo;
