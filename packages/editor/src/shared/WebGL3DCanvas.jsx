/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – 3D Canvas Component
 * Reusable WebGL 2.0 canvas component with built-in camera controls.
 * Provides pan, rotate, and zoom functionality for 3D viewing.
 */

import { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { clamp } from 'pixospritz-math';
import { buildViewportCameraMatrices } from 'pixospritz-core/engine/core/render/ViewportMeshBuilder.js';
import { initWebGL2, resizeCanvas, releaseWebGLContext } from './webglUtils.js';

const MIN_DISTANCE = 3;
const MAX_DISTANCE = 160;
const MIN_PERSPECTIVE_TILT = (8 * Math.PI) / 180;
const MAX_PERSPECTIVE_TILT = (85 * Math.PI) / 180;
const DEFAULT_ELEVATION_RAD = ((90 - 42) * Math.PI) / 180; // Matches Console's 42° isometric pitch

/**
 * Build the camera position and matrices for a given camera + projection.
 * Delegates to core-js's canonical `buildViewportCameraMatrices` so the Studio
 * Map Editor viewport matches Console (`RenderManager` + `CameraManager`) 1-to-1
 * with +X right, +Y down (row 0 at top), and +Z up (no mirroring).
 * @param {Camera} camera - Camera.
 * @param {string} viewMode - View mode.
 * @param {number} viewportWidth - Viewport width.
 * @param {number} viewportHeight - Viewport height.
 * @returns {{ projectionMatrix: Float32Array|number[], viewMatrix: Float32Array|number[], cameraPos: Array<any>, aspect: number }}
 */
export function buildCameraMatrices(camera, viewMode, viewportWidth, viewportHeight) {
  return buildViewportCameraMatrices(camera, viewMode, viewportWidth, viewportHeight);
}

/**
 * WebGL3DCanvas - A reusable 3D canvas with camera controls
 *
 * @param {Function} onRender - Render callback (gl, projectionMatrix, viewMatrix, camera, showGrid, cameraPos, frameTimeSec)
 * @param {Function} onInit - Optional callback when WebGL initializes. Receives (gl)
 * @param {Object} initialCamera - Initial camera settings (persisted per tool)
 * @param {Function} onCellClick - Optional callback when a cell is clicked (map editing)
 * @param {Function} onCellHover - Optional callback for pointer hover (cell highlighting / drag paint)
 * @param {Object} style - Additional canvas container styles
 * @param {boolean} showControls - Render the floating control popover
 * @param {'2D'|'3D'} viewMode - Projection mode
 * @returns {JSX.Element}
 */
export default function WebGL3DCanvas({
  onRender,
  onInit,
  initialCamera = {},
  cameraPreset = null,
  onCameraChange = null,
  onCellClick,
  onCellHover,
  paintDragEnabled = false,
  showGrid: controlledShowGrid,
  onShowGridChange,
  onStrokeStart,
  onStrokeEnd,
  style = {},
  showControls = true,
  viewMode = '3D',
  interactive = true,
  transparentBackground = false,
}) {
  const canvasRef = useRef(null);
  const glRef = useRef(null);
  const animationFrameRef = useRef(null);
  const dragMovedRef = useRef(false);
  const pointerDownRef = useRef(false);
  const spaceHeldRef = useRef(false);

  // Seed only from the initial camera; later reseeds are keyed on map dims
  // (see the ``defaultCamera`` effect below).
  const defaultCamera = useMemo(
    () => ({
      distance: initialCamera.distance ?? 25,
      angleX: initialCamera.angleX ?? DEFAULT_ELEVATION_RAD,
      angleY: initialCamera.angleY ?? 0,
      centerX: initialCamera.centerX ?? 8.5,
      centerY: initialCamera.centerY ?? 9.5,
      centerZ: initialCamera.centerZ ?? 0,
    }),
    [
      initialCamera.distance,
      initialCamera.angleX,
      initialCamera.angleY,
      initialCamera.centerX,
      initialCamera.centerY,
      initialCamera.centerZ,
    ]
  );

  const [camera, setCamera] = useState(defaultCamera);
  // Keep camera state in a ref so the render loop and pointer handlers read
  // the latest value (no stale closures, no re-registering rAF every move).
  const cameraRef = useRef(camera);
  useEffect(() => {
    cameraRef.current = camera;
    onCameraChange?.(camera);
  }, [camera, onCameraChange]);

  const viewModeRef = useRef(viewMode);
  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  const transparentBgRef = useRef(transparentBackground);
  useEffect(() => {
    transparentBgRef.current = transparentBackground;
  }, [transparentBackground]);

  // When the host swaps maps the camera seed changes — reseed.
  useEffect(() => {
    setCamera(defaultCamera);
  }, [defaultCamera]);

  const [isDragging, setIsDragging] = useState(false);
  const interactStateRef = useRef({
    lastX: 0,
    lastY: 0,
    mode: null, // 'paint' | 'pan' | 'orbit'
    wasPaintStroke: false,
  });
  const [internalShowGrid, setInternalShowGrid] = useState(true);
  const showGrid = controlledShowGrid !== undefined ? controlledShowGrid : internalShowGrid;
  const toggleShowGrid = useCallback(() => {
    const next = !showGrid;
    setInternalShowGrid(next);
    onShowGridChange?.(next);
  }, [showGrid, onShowGridChange]);

  useEffect(() => {
    if (!cameraPreset || !cameraPreset.nonce) return;
    setCamera(prev => {
      const next = { ...prev };
      if (typeof cameraPreset.angleX === 'number') next.angleX = cameraPreset.angleX;
      if (typeof cameraPreset.angleY === 'number') next.angleY = cameraPreset.angleY;
      if (typeof cameraPreset.distance === 'number') next.distance = cameraPreset.distance;
      if (typeof cameraPreset.centerX === 'number') next.centerX = cameraPreset.centerX;
      if (typeof cameraPreset.centerY === 'number') next.centerY = cameraPreset.centerY;
      if (typeof cameraPreset.centerZ === 'number') next.centerZ = cameraPreset.centerZ;
      if (typeof cameraPreset.deltaAngleX === 'number') {
        next.angleX = clamp(
          next.angleX + cameraPreset.deltaAngleX,
          MIN_PERSPECTIVE_TILT,
          MAX_PERSPECTIVE_TILT
        );
      }
      if (typeof cameraPreset.deltaAngleY === 'number') {
        next.angleY = next.angleY + cameraPreset.deltaAngleY;
      }
      if (typeof cameraPreset.zoomFactor === 'number') {
        next.distance = clamp(next.distance * cameraPreset.zoomFactor, MIN_DISTANCE, MAX_DISTANCE);
      }
      return next;
    });
  }, [cameraPreset]);

  const scheduleRenderRef = useRef(() => {});

  // Initialize WebGL (once)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const gl = initWebGL2(canvas);
    if (!gl) {
      console.error('Failed to initialize WebGL 2.0');
      return undefined;
    }
    glRef.current = gl;
    if (onInit) onInit(gl);

    const handleContextLost = event => {
      event.preventDefault();
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
    const handleContextRestored = () => {
      const restored = initWebGL2(canvas);
      if (restored) {
        glRef.current = restored;
        onInit?.(restored);
        scheduleRenderRef.current();
      }
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    // DPR-aware resize driven by the container box, not window resize:
    // tool panels resize when sidebars drag, drawers open, or the tab is
    // shown again — window 'resize' alone leaves a scaled/blurry canvas.
    const observe = () => {
      if (resizeCanvas(canvas, gl) || (canvas.clientWidth > 0 && canvas.clientHeight > 0)) {
        scheduleRenderRef.current();
      }
    };
    observe();
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => observe()) : null;
    observer?.observe(canvas);
    window.addEventListener('resize', observe);

    return () => {
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      observer?.disconnect();
      window.removeEventListener('resize', observe);
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      if (glRef.current) releaseWebGLContext(glRef.current);
      glRef.current = null;
    };
  }, [onInit]);

  // Demand-driven WebGL render scheduler — eliminates continuous 60fps GPU burn
  // on static/hidden tabs while staying responsive at 60fps during interactions.
  const renderRef = useRef(null);
  renderRef.current = frameTimeSec => {
    const gl = glRef.current;
    const canvas = canvasRef.current;
    if (!gl || !canvas) return;
    if (typeof canvas.closest === 'function' && canvas.closest('[hidden]')) return;

    if (transparentBgRef.current) {
      gl.clearColor(0, 0, 0, 0);
    } else {
      gl.clearColor(0.047, 0.047, 0.07, 1.0);
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    const cam = cameraRef.current;
    const mode = viewModeRef.current;
    const { projectionMatrix, viewMatrix, cameraPos } = buildCameraMatrices(
      cam,
      mode,
      canvas.width,
      canvas.height
    );

    if (onRender)
      onRender(gl, projectionMatrix, viewMatrix, cam, showGrid, cameraPos, frameTimeSec);
  };

  useEffect(() => {
    let active = true;
    const shouldPause = () =>
      Boolean(
        (typeof window !== 'undefined' && window.__PIXOS_PLAYTEST_ACTIVE__) ||
        (typeof document !== 'undefined' && document.hidden)
      );

    const stopLoop = () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };

    const drawOnce = timestamp => {
      animationFrameRef.current = null;
      if (!active || shouldPause()) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (typeof canvas.closest === 'function' && canvas.closest('[hidden]')) return;
      if (canvas.clientWidth > 0 || canvas.width > 0) {
        renderRef.current?.(Number.isFinite(timestamp) ? timestamp / 1000 : null);
      }
    };

    const scheduleRender = () => {
      if (!active || shouldPause() || animationFrameRef.current) return;
      animationFrameRef.current = requestAnimationFrame(drawOnce);
    };

    scheduleRenderRef.current = scheduleRender;

    const syncPause = () => {
      if (!active) return;
      if (shouldPause()) {
        stopLoop();
      } else {
        scheduleRender();
      }
    };

    scheduleRender();
    window.addEventListener('pixos:playtest-active', syncPause);
    document.addEventListener('visibilitychange', syncPause);
    return () => {
      active = false;
      scheduleRenderRef.current = () => {};
      window.removeEventListener('pixos:playtest-active', syncPause);
      document.removeEventListener('visibilitychange', syncPause);
      stopLoop();
    };
  }, [onRender, showGrid, viewMode, transparentBackground]);

  // Re-render whenever React-committed camera state changes (presets/reset/zoom buttons)
  useEffect(() => {
    scheduleRenderRef.current();
  }, [camera]);

  // Mutation / camera helpers
  const panBy = useCallback((dxPixels, dyPixels) => {
    const prev = cameraRef.current;
    const mode = viewModeRef.current;
    const speed = mode === '2D' ? prev.distance * 0.0022 : prev.distance * 0.004;
    let next;
    if (mode === '2D') {
      next = {
        ...prev,
        centerX: prev.centerX - dxPixels * speed,
        centerY: prev.centerY - dyPixels * speed,
      };
    } else {
      const rightX = Math.cos(prev.angleY);
      const rightY = -Math.sin(prev.angleY);
      const downX = Math.sin(prev.angleY);
      const downY = Math.cos(prev.angleY);
      next = {
        ...prev,
        centerX: prev.centerX - (rightX * dxPixels + downX * dyPixels) * speed,
        centerY: prev.centerY - (rightY * dxPixels + downY * dyPixels) * speed,
      };
    }
    cameraRef.current = next;
    scheduleRenderRef.current();
  }, []);

  const zoomBy = useCallback(factor => {
    setCamera(prev => ({
      ...prev,
      distance: clamp(prev.distance * factor, MIN_DISTANCE, MAX_DISTANCE),
    }));
  }, []);

  const handlePointerDown = useCallback(
    e => {
      if (!interactive) return;
      dragMovedRef.current = false;
      pointerDownRef.current = true;
      const wantsPan =
        e.button === 1 || e.button === 2 || e.altKey || e.shiftKey || spaceHeldRef.current;
      const wantsPaint =
        paintDragEnabled && e.button === 0 && !wantsPan && !e.metaKey && !e.ctrlKey;

      const mode = wantsPaint ? 'paint' : wantsPan ? 'pan' : 'orbit';
      setIsDragging(mode !== 'paint');
      interactStateRef.current = {
        lastX: e.clientX,
        lastY: e.clientY,
        mode,
        wasPaintStroke: false,
      };
      e.currentTarget.setPointerCapture?.(e.pointerId);

      if (wantsPaint && canvasRef.current) {
        onStrokeStart?.();
        const rect = canvasRef.current.getBoundingClientRect();
        onCellClick?.(e.clientX - rect.left, e.clientY - rect.top, cameraRef.current, e);
      }
    },
    [interactive, paintDragEnabled, onCellClick, onStrokeStart]
  );

  const handlePointerMove = useCallback(
    e => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;

      if (onCellHover) {
        const hoverChanged = onCellHover(localX, localY, cameraRef.current, e);
        if (hoverChanged !== false) scheduleRenderRef.current();
      }
      if (!pointerDownRef.current) return;

      const state = interactStateRef.current;
      const dx = e.clientX - state.lastX;
      const dy = e.clientY - state.lastY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) dragMovedRef.current = true;
      state.lastX = e.clientX;
      state.lastY = e.clientY;

      if (state.mode === 'paint') {
        return;
      }

      const mode = viewModeRef.current;
      // 2D pans; 3D pans with pan modifier/right/middle, orbits otherwise.
      if (state.mode === 'pan' || mode === '2D') {
        panBy(dx, dy);
      } else {
        const prev = cameraRef.current;
        cameraRef.current = {
          ...prev,
          angleY: prev.angleY - dx * 0.005,
          angleX: clamp(prev.angleX + dy * 0.005, MIN_PERSPECTIVE_TILT, MAX_PERSPECTIVE_TILT),
        };
        scheduleRenderRef.current();
      }
    },
    [onCellHover, panBy]
  );

  const endPointer = useCallback(
    e => {
      const wasPainting = interactStateRef.current.mode === 'paint';
      if (wasPainting) {
        interactStateRef.current.wasPaintStroke = true;
      }
      const wasCameraMove =
        interactStateRef.current.mode === 'pan' || interactStateRef.current.mode === 'orbit';
      interactStateRef.current.mode = null;
      pointerDownRef.current = false;
      setIsDragging(false);
      if (wasCameraMove) {
        setCamera(cameraRef.current);
      }
      onStrokeEnd?.();
      if (e?.currentTarget?.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    },
    [onStrokeEnd]
  );

  useEffect(() => {
    const onBlur = () => {
      spaceHeldRef.current = false;
      if (pointerDownRef.current || interactStateRef.current.mode) {
        interactStateRef.current.mode = null;
        pointerDownRef.current = false;
        setIsDragging(false);
        onStrokeEnd?.();
      }
    };
    const onKeyUpWindow = e => {
      if (e.key === ' ') spaceHeldRef.current = false;
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('keyup', onKeyUpWindow);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keyup', onKeyUpWindow);
    };
  }, [onStrokeEnd]);

  const handleWheel = useCallback(
    e => {
      if (!interactive) return;
      e.preventDefault();
      zoomBy(e.deltaY > 0 ? 1.1 : 1 / 1.1);
    },
    [interactive, zoomBy]
  );

  const handleClick = useCallback(
    e => {
      if (interactStateRef.current.wasPaintStroke) {
        interactStateRef.current.wasPaintStroke = false;
        dragMovedRef.current = false;
        return;
      }
      if (dragMovedRef.current) {
        dragMovedRef.current = false;
        return;
      }
      if (onCellClick && canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        onCellClick(e.clientX - rect.left, e.clientY - rect.top, cameraRef.current, e);
      }
    },
    [onCellClick]
  );

  // Right-click is a first-class tool input (erase / secondary action):
  // never show the browser menu, and only forward it when it wasn't a pan-drag.
  const handleContextMenu = useCallback(
    e => {
      e.preventDefault();
      if (dragMovedRef.current) {
        dragMovedRef.current = false;
        return;
      }
      if (onCellClick && canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        onCellClick(e.clientX - rect.left, e.clientY - rect.top, cameraRef.current, e);
      }
    },
    [onCellClick]
  );

  // Keyboard camera controls while the canvas is focused (WASD/arrows pan,
  // +/- zoom). Keeps tool switching (P/E/I …) on the tool level.
  const onKeyDown = useCallback(
    e => {
      if (!interactive) return;
      if (e.key === ' ') {
        spaceHeldRef.current = true;
        return;
      }
      const step = 0.6;
      const map = {
        arrowleft: () => panBy(step * 20, 0),
        arrowright: () => panBy(-step * 20, 0),
        arrowup: () => panBy(0, step * 20),
        arrowdown: () => panBy(0, -step * 20),
        '+': () => zoomBy(1 / 1.15),
        '=': () => zoomBy(1 / 1.15),
        '-': () => zoomBy(1.15),
      };
      const action = map[e.key.toLowerCase()];
      if (action) {
        e.preventDefault();
        action();
      }
    },
    [interactive, panBy, zoomBy]
  );

  const resetCamera = useCallback(() => setCamera(defaultCamera), [defaultCamera]);

  const cursor = isDragging ? 'grabbing' : paintDragEnabled ? 'crosshair' : 'default';

  return (
    <div className="webgl-canvas" style={{ position: 'relative', ...style }}>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-label={`Map viewport (${viewMode})`}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          touchAction: 'none',
          cursor,
          outline: 'none',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onWheel={handleWheel}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        onKeyDown={onKeyDown}
      />
      {showControls && (
        <div className="webgl-canvas__hud" aria-hidden="true">
          <div className="webgl-canvas__hud-hint">
            {viewMode === '2D'
              ? 'Drag to pan · Scroll to zoom'
              : 'Left-drag rotate · Alt/right-drag pan · Scroll zoom'}
          </div>
          <div className="webgl-canvas__hud-actions">
            <button type="button" className="webgl-canvas__hud-btn" onClick={resetCamera}>
              Recenter
            </button>
            <button
              type="button"
              className={`webgl-canvas__hud-btn${showGrid ? ' is-active' : ''}`}
              onClick={toggleShowGrid}
            >
              Grid
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
