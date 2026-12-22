/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * MapCameraGizmo — Top-right graphical 3D orientation gizmo & camera controls
 * for the Map Editor viewport.
 *
 * Lets creators orbit by dragging the axis sphere, click any axis handle
 * (+X, -X, +Y, -Y, +Z Top, or center Iso) to snap views, rotate in 45° steps,
 * zoom in/out, recenter, and switch between 3D and 2D without memorizing keys.
 */

import { useEffect, useRef, useState, useMemo } from 'react';
import { Crosshair, Minus, Plus, RotateCcw, RotateCw } from 'lucide-react';

const ISO_ELEVATION_RAD = ((90 - 42) * Math.PI) / 180;
const AXIS_RADIUS = 26;
const CENTER = 38;

const CARDINAL_AXES = [
  { id: 'posX', label: 'X', vec: [1, 0, 0], positive: true, title: 'Snap to East (+X) view' },
  { id: 'negX', label: '-X', vec: [-1, 0, 0], positive: false, title: 'Snap to West (-X) view' },
  { id: 'posY', label: 'Y', vec: [0, 1, 0], positive: true, title: 'Snap to South (+Y) view' },
  { id: 'negY', label: '-Y', vec: [0, -1, 0], positive: false, title: 'Snap to North (-Y) view' },
  { id: 'posZ', label: 'Z', vec: [0, 0, 1], positive: true, title: 'Snap to Top-Down (+Z) view' },
  {
    id: 'negZ',
    label: '-Z',
    vec: [0, 0, -1],
    positive: false,
    title: 'Snap to Isometric 3/4 view',
  },
];

/**
 * Projects a world unit vector into 2D gizmo space matching
 * `buildViewportCameraMatrices` (Z-up, +X right, +Y down, yaw around Z, pitch from Z).
 * @param {[number, number, number]} vec
 * @param {number} angleX
 * @param {number} angleY
 */
function projectAxis([vx, vy, vz], angleX, angleY) {
  const cosYaw = Math.cos(angleY);
  const sinYaw = Math.sin(angleY);
  // Rotate around world Z by yaw
  const rx = vx * cosYaw - vy * sinYaw;
  const ry = vx * sinYaw + vy * cosYaw;
  const rz = vz;

  // Pitch from top-down (angleX = 0 -> looking straight down -Z; angleX = pi/2 -> horizon)
  const cosPitch = Math.cos(angleX);
  const sinPitch = Math.sin(angleX);
  const screenX = rx;
  const screenY = ry * cosPitch - rz * sinPitch;
  const depth = ry * sinPitch + rz * cosPitch;
  return {
    x: CENTER + screenX * AXIS_RADIUS,
    y: CENTER + screenY * AXIS_RADIUS,
    depth,
  };
}

/**
 * @param {{
 *   cameraPose: { angleX: number, angleY: number },
 *   viewMode: '2D'|'3D',
 *   onOrbitDelta: (deltaAngleY: number, deltaAngleX: number) => void,
 *   onSnapView: (preset: { angleX: number, angleY: number, viewMode?: '2D'|'3D' }) => void,
 *   onZoom: (factor: number) => void,
 *   onRecenter: () => void,
 *   onToggleViewMode: () => void,
 * }} props
 */
export function MapCameraGizmo({
  cameraPose = { angleX: ISO_ELEVATION_RAD, angleY: 0 },
  viewMode = '3D',
  onOrbitDelta,
  onSnapView,
  onZoom,
  onRecenter,
  onToggleViewMode,
}) {
  const dragRef = useRef(null);
  const [isOrbiting, setIsOrbiting] = useState(false);

  useEffect(() => {
    const resetOrbit = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setIsOrbiting(false);
    };
    window.addEventListener('blur', resetOrbit);
    return () => window.removeEventListener('blur', resetOrbit);
  }, []);

  const angleX = viewMode === '2D' ? 0.01 : (cameraPose?.angleX ?? ISO_ELEVATION_RAD);
  const angleY = viewMode === '2D' ? 0 : (cameraPose?.angleY ?? 0);

  const projectedAxes = useMemo(() => {
    return CARDINAL_AXES.map(axis => ({
      ...axis,
      ...projectAxis(axis.vec, angleX, angleY),
    })).sort((a, b) => a.depth - b.depth);
  }, [angleX, angleY]);

  const handlePointerDown = e => {
    if (e.button !== 0) return;
    e.stopPropagation();
    dragRef.current = { lastX: e.clientX, lastY: e.clientY, moved: false };
    setIsOrbiting(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = e => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    if (drag.moved) {
      onOrbitDelta?.(-dx * 0.012, dy * 0.012);
    }
  };

  const handlePointerUp = e => {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const wasMoved = Boolean(dragRef.current?.moved);
    dragRef.current = null;
    setIsOrbiting(false);
    return wasMoved;
  };

  const snapAxis = (e, axisId) => {
    e.stopPropagation();
    if (dragRef.current?.moved) return;
    switch (axisId) {
      case 'posZ':
        onSnapView?.({ angleX: 0.14, angleY: 0, viewMode: '2D' });
        break;
      case 'negZ':
        onSnapView?.({ angleX: ISO_ELEVATION_RAD, angleY: 0, viewMode: '3D' });
        break;
      case 'posX':
        onSnapView?.({ angleX: ISO_ELEVATION_RAD, angleY: Math.PI / 2, viewMode: '3D' });
        break;
      case 'negX':
        onSnapView?.({ angleX: ISO_ELEVATION_RAD, angleY: -Math.PI / 2, viewMode: '3D' });
        break;
      case 'posY':
        onSnapView?.({ angleX: ISO_ELEVATION_RAD, angleY: 0, viewMode: '3D' });
        break;
      case 'negY':
        onSnapView?.({ angleX: ISO_ELEVATION_RAD, angleY: Math.PI, viewMode: '3D' });
        break;
      default:
        break;
    }
  };

  return (
    <div className="map-camera-gizmo" aria-label="Camera Viewport Controls">
      <div
        className={`map-camera-gizmo__orb${isOrbiting ? ' is-orbiting' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        title="Drag to orbit camera · Click X/Y/Z handles to snap view"
      >
        <svg viewBox="0 0 76 76" className="map-camera-gizmo__svg" aria-hidden="true">
          <circle cx={CENTER} cy={CENTER} r={33} className="map-camera-gizmo__ring" />
          {projectedAxes.map(axis => (
            <g
              key={axis.id}
              data-axis={axis.id}
              className={`map-camera-gizmo__axis${axis.positive ? ' is-pos' : ' is-neg'}`}
              onClick={e => snapAxis(e, axis.id)}
            >
              <title>{axis.title}</title>
              <line x1={CENTER} y1={CENTER} x2={axis.x} y2={axis.y} />
              <circle cx={axis.x} cy={axis.y} r={axis.positive ? 8 : 5.5} />
              {axis.positive && (
                <text x={axis.x} y={axis.y + 3.2} textAnchor="middle">
                  {axis.label}
                </text>
              )}
            </g>
          ))}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={4.2}
            className="map-camera-gizmo__hub"
            onClick={e => snapAxis(e, 'negZ')}
          >
            <title>Reset to Isometric 3D view</title>
          </circle>
        </svg>
      </div>

      <div className="map-camera-gizmo__controls" role="group" aria-label="Camera quick actions">
        <button
          type="button"
          className="map-camera-gizmo__btn"
          onClick={() => onOrbitDelta?.(Math.PI / 4, 0)}
          aria-label="Orbit camera left 45 degrees"
          title="Orbit left 45°"
        >
          <RotateCcw size={12} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="map-camera-gizmo__btn"
          onClick={() => onOrbitDelta?.(-Math.PI / 4, 0)}
          aria-label="Orbit camera right 45 degrees"
          title="Orbit right 45°"
        >
          <RotateCw size={12} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="map-camera-gizmo__btn"
          onClick={() => onZoom?.(1 / 1.2)}
          aria-label="Zoom in"
          title="Zoom in"
        >
          <Plus size={12} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="map-camera-gizmo__btn"
          onClick={() => onZoom?.(1.2)}
          aria-label="Zoom out"
          title="Zoom out"
        >
          <Minus size={12} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="map-camera-gizmo__btn"
          onClick={onRecenter}
          aria-label="Recenter camera"
          title="Recenter camera"
        >
          <Crosshair size={12} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="map-camera-gizmo__btn map-camera-gizmo__btn--mode"
          onClick={onToggleViewMode}
          aria-label={`Switch to ${viewMode === '3D' ? '2D' : '3D'} view`}
          title={`Switch to ${viewMode === '3D' ? '2D top-down' : '3D isometric'} view`}
        >
          {viewMode}
        </button>
      </div>
    </div>
  );
}

export default MapCameraGizmo;
