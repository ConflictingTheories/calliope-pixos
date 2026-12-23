import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  Box,
  Camera,
  Check,
  Crosshair,
  Eye,
  EyeOff,
  Film,
  Move,
  Route,
  Sparkles,
  Trash2,
  Video,
} from 'lucide-react';
import {
  projectMapCoordsToStage,
  unprojectStageToMapCoords,
  sampleMovementPath,
} from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';
import { CutsceneCameraPanel, CutsceneTransitionPanel } from './CutsceneDirectorPanels.jsx';
import CutsceneFrustumSvg, { isFinitePoint } from './CutsceneFrustumSvg.jsx';
import './CutsceneStageOverlay.css';

const EASE_OPTIONS = ['smoothstep', 'linear', 'quadOut', 'quadIn', 'quadInOut'];

/**
 * Interactive graphical Director Overlay for the CutscenePlayer stage.
 * - Switches seamlessly between Diorama View (with 3D Cutscene Camera Rig & Frustum)
 *   and Game Cam View (exact in-game framing).
 * - Enables direct camera orbit, pan, zoom, roll, shot presets, target dragging,
 *   quick-apply transitions with live preview, spline path plotting, and actor drag.
 */
export default function CutsceneStageOverlay({
  sceneMode,
  playing,
  hasWebGLMap = false,
  viewPerspective = 'diorama',
  effectivePerspective = 'diorama',
  onChangeViewPerspective = null,
  dioramaCamera = null,
  onDioramaCameraChange = null,
  onResetDioramaCamera = null,
  projectedFrustum = null,
  cutsceneCameraWorld = null,
  selectedEvent = null,
  onUpdateSelectedDirective = null,
  onPreviewTransition = null,
  mapWidth = 20,
  mapHeight = 16,
  actors = {},
  actorPaths = {},
  camera = null,
  cameraRail = null,
  atmosphere = null,
  postProcessing = null,
  lightsCount = 0,
  onInsertDirective = null,
  onMoveActor = null,
  onCameraChange = null,
  onResetCamera = null,
  onTogglePlay = null,
  onStepEvent = null,
  projectWorldPoint = null,
  unprojectStagePoint = null,
}) {
  const [gizmosVisible, setGizmosVisible] = useState(true);
  const [toolMode, setToolMode] = useState('select'); // 'select' | 'camera' | 'transition' | 'path' | 'rail'
  const [selectedActorId, setSelectedActorId] = useState('');
  const [draftPoints, setDraftPoints] = useState([]);
  const [pathEase, setPathEase] = useState('smoothstep');
  const [pathDuration, setPathDuration] = useState(1200);
  const [camDuration, setCamDuration] = useState(450);
  const [transEffect, setTransEffect] = useState('fade_out');
  const [transDirection, setTransDirection] = useState('out');
  const [transDuration, setTransDuration] = useState(550);
  const [draggingActorId, setDraggingActorId] = useState(null);
  const [draggingCamTarget, setDraggingCamTarget] = useState(false);
  const [camDragging, setCamDragging] = useState(false);
  const camDragRef = useRef(null);
  const overlayRef = useRef(null);

  const isLive = sceneMode === 'live';
  const isDiorama = effectivePerspective === 'diorama';
  const selectedIsCamera =
    selectedEvent?.ast?.type === 'camera' ||
    (typeof selectedEvent?.command === 'string' &&
      /^@camera\b/i.test(selectedEvent.command.trim()));
  const selectedIsTransition =
    selectedEvent?.ast?.type === 'transition' ||
    (typeof selectedEvent?.command === 'string' &&
      /^@transition\b/i.test(selectedEvent.command.trim()));

  const actorIds = useMemo(() => {
    const ids = Object.keys(actors || {});
    return ids.length > 0 ? ids : ['hero'];
  }, [actors]);

  const activeActorId =
    selectedActorId && actorIds.includes(selectedActorId) ? selectedActorId : actorIds[0];

  const camRoll = Math.round(Number(camera?.roll ?? camera?.rotate ?? 0));
  const camYaw = Math.round(Number(camera?.yaw ?? 0));
  const camPitch = Math.round(Number.isFinite(camera?.pitch) ? camera.pitch : 42);
  const camDistance = Number.isFinite(camera?.distance)
    ? Math.round(camera.distance * 10) / 10
    : Math.round((18 / Math.max(0.25, camera?.scale || 1)) * 10) / 10;
  const camFocusX = Number.isFinite(camera?.focusX)
    ? Math.round(camera.focusX * 10) / 10
    : Math.round((mapWidth / 2) * 10) / 10;
  const camFocusY = Number.isFinite(camera?.focusY)
    ? Math.round(camera.focusY * 10) / 10
    : Math.round((mapHeight / 2) * 10) / 10;

  const updateCamera = useCallback(
    updater => {
      if (typeof onCameraChange !== 'function') return;
      onCameraChange(prev => {
        const base = prev || {
          x: 0,
          y: 0,
          scale: 1,
          rotate: 0,
          roll: 0,
          yaw: 0,
          focusX: null,
          focusY: null,
          focusZ: 0,
          pitch: null,
          distance: null,
          fov: 45,
        };
        return typeof updater === 'function' ? updater(base) : { ...base, ...updater };
      });
    },
    [onCameraChange]
  );

  const updateDiorama = useCallback(
    updater => {
      if (typeof onDioramaCameraChange !== 'function') return;
      onDioramaCameraChange(prev => {
        const base = prev ||
          dioramaCamera || {
            focusX: mapWidth / 2,
            focusY: mapHeight / 2,
            focusZ: 0,
            distance: 24,
            yaw: -26,
            pitch: 48,
            roll: 0,
          };
        return typeof updater === 'function' ? updater(base) : { ...base, ...updater };
      });
    },
    [onDioramaCameraChange, dioramaCamera, mapWidth, mapHeight]
  );

  const nudgeCamera = useCallback(
    (dx, dy, targetDiorama = false) => {
      const fn = targetDiorama ? updateDiorama : updateCamera;
      fn(prev => {
        if (isLive) {
          const curX = Number.isFinite(prev.focusX) ? prev.focusX : mapWidth / 2;
          const curY = Number.isFinite(prev.focusY) ? prev.focusY : mapHeight / 2;
          const yawRad = ((prev.yaw || 0) * Math.PI) / 180;
          const worldDx = Math.cos(yawRad) * dx + Math.sin(yawRad) * dy;
          const worldDy = -Math.sin(yawRad) * dx + Math.cos(yawRad) * dy;
          const nextX = Math.max(
            -4,
            Math.min(mapWidth + 4, Math.round((curX + worldDx) * 10) / 10)
          );
          const nextY = Math.max(
            -4,
            Math.min(mapHeight + 4, Math.round((curY + worldDy) * 10) / 10)
          );
          return {
            ...prev,
            focusX: nextX,
            focusY: nextY,
            x: Math.max(-240, Math.min(240, (nextX - mapWidth / 2) * 8)),
            y: Math.max(-180, Math.min(180, -(nextY - mapHeight / 2) * 8)),
          };
        }
        return {
          ...prev,
          x: Math.max(-240, Math.min(240, (prev.x || 0) - dx * 20)),
          y: Math.max(-180, Math.min(180, (prev.y || 0) - dy * 20)),
        };
      });
    },
    [isLive, mapWidth, mapHeight, updateCamera, updateDiorama]
  );

  const zoomCamera = useCallback(
    (delta, targetDiorama = false) => {
      const fn = targetDiorama ? updateDiorama : updateCamera;
      fn(prev => {
        const curDist = Number.isFinite(prev.distance)
          ? prev.distance
          : 16.5 / Math.max(0.25, prev.scale || 1);
        const nextDist = Math.max(3, Math.min(60, Math.round((curDist + delta) * 10) / 10));
        const nextScale = Math.max(0.4, Math.min(3, Math.round((16.5 / nextDist) * 100) / 100));
        return { ...prev, distance: nextDist, scale: nextScale };
      });
    },
    [updateCamera, updateDiorama]
  );

  const orbitCamera = useCallback(
    (dYaw, dPitch, targetDiorama = false) => {
      const fn = targetDiorama ? updateDiorama : updateCamera;
      fn(prev => {
        const nextYaw = (((prev.yaw || 0) + dYaw + 540) % 360) - 180;
        const curPitch = Number.isFinite(prev.pitch) ? prev.pitch : 42;
        const nextPitch = Math.max(5, Math.min(82, Math.round(curPitch + dPitch)));
        return { ...prev, yaw: Math.round(nextYaw), pitch: nextPitch };
      });
    },
    [updateCamera, updateDiorama]
  );

  // Standard editor & game viewport keyboard shortcuts (WASD/Arrows pan, Q/E yaw, R/F pitch,
  // Z/X/+/- zoom, C toggle Diorama/Game Cam, 0/Home reset camera, Space play/stop, [/] step cues)
  useEffect(() => {
    const onKeyDown = e => {
      if (e.ctrlKey || e.metaKey) return;
      const t = e.target;
      if (
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.tagName === 'SELECT' ||
          t.isContentEditable ||
          t.closest?.('.monaco-editor'))
      ) {
        return;
      }
      const key = e.key;
      const lower = key.toLowerCase();

      if (key === ' ') {
        if (typeof onTogglePlay === 'function') {
          e.preventDefault();
          onTogglePlay();
        }
        return;
      }
      if (key === '[') {
        if (typeof onStepEvent === 'function') {
          e.preventDefault();
          onStepEvent(-1);
        }
        return;
      }
      if (key === ']') {
        if (typeof onStepEvent === 'function') {
          e.preventDefault();
          onStepEvent(1);
        }
        return;
      }
      if (playing) return;

      if (lower === 'c' && isLive && hasWebGLMap && typeof onChangeViewPerspective === 'function') {
        e.preventDefault();
        onChangeViewPerspective(viewPerspective === 'diorama' ? 'game' : 'diorama');
        return;
      }

      const targetDiorama =
        isLive && hasWebGLMap && isDiorama && typeof onDioramaCameraChange === 'function';

      if (lower === 'w' || key === 'ArrowUp') {
        e.preventDefault();
        nudgeCamera(0, -1, targetDiorama);
      } else if (lower === 's' || key === 'ArrowDown') {
        e.preventDefault();
        nudgeCamera(0, 1, targetDiorama);
      } else if (lower === 'a' || key === 'ArrowLeft') {
        e.preventDefault();
        nudgeCamera(-1, 0, targetDiorama);
      } else if (lower === 'd' || key === 'ArrowRight') {
        e.preventDefault();
        nudgeCamera(1, 0, targetDiorama);
      } else if (lower === 'q') {
        e.preventDefault();
        orbitCamera(-8, 0, targetDiorama);
      } else if (lower === 'e') {
        e.preventDefault();
        orbitCamera(8, 0, targetDiorama);
      } else if (lower === 'r') {
        e.preventDefault();
        orbitCamera(0, -5, targetDiorama);
      } else if (lower === 'f') {
        e.preventDefault();
        orbitCamera(0, 5, targetDiorama);
      } else if (lower === 'z' || key === '=' || key === '+') {
        e.preventDefault();
        zoomCamera(-1.5, targetDiorama);
      } else if (lower === 'x' || key === '-' || key === '_') {
        e.preventDefault();
        zoomCamera(1.5, targetDiorama);
      } else if (key === '0' || key === 'Home') {
        e.preventDefault();
        if (targetDiorama && typeof onResetDioramaCamera === 'function') {
          onResetDioramaCamera();
        } else if (typeof onResetCamera === 'function') {
          onResetCamera();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    playing,
    isLive,
    hasWebGLMap,
    isDiorama,
    viewPerspective,
    onChangeViewPerspective,
    onDioramaCameraChange,
    onResetDioramaCamera,
    onResetCamera,
    onTogglePlay,
    onStepEvent,
    nudgeCamera,
    orbitCamera,
    zoomCamera,
  ]);

  const buildCurrentCameraDirective = useCallback(() => {
    const parts = [
      `x=${camFocusX}`,
      `y=${camFocusY}`,
      `distance=${camDistance}`,
      `yaw=${camYaw}`,
      `pitch=${camPitch}`,
      `duration=${Math.max(50, Number(camDuration) || 450)}`,
    ];
    if (camRoll !== 0) parts.push(`roll=${camRoll}`);
    const lines = [`@camera focus [${parts.join(',')}]`];
    if (camRoll !== 0) {
      lines.push(`@camera roll ${camRoll} [duration=${Math.max(50, Number(camDuration) || 350)}]`);
    }
    return lines.join('\n');
  }, [camFocusX, camFocusY, camDistance, camYaw, camPitch, camDuration, camRoll]);

  const handleInsertCameraKeyframe = useCallback(() => {
    if (typeof onInsertDirective !== 'function') return;
    onInsertDirective(buildCurrentCameraDirective());
  }, [onInsertDirective, buildCurrentCameraDirective]);

  const handleUpdateCameraCue = useCallback(() => {
    if (typeof onUpdateSelectedDirective !== 'function') return;
    onUpdateSelectedDirective(buildCurrentCameraDirective().split('\n')[0]);
  }, [onUpdateSelectedDirective, buildCurrentCameraDirective]);

  const applyShotPreset = useCallback(
    preset => {
      updateCamera(prev => ({
        ...prev,
        distance: preset.distance,
        scale: Math.max(0.5, Math.min(2.5, Math.round((18 / preset.distance) * 100) / 100)),
        pitch: preset.pitch,
        roll: preset.roll,
        rotate: preset.roll,
      }));
    },
    [updateCamera]
  );

  const buildTransitionDirective = useCallback(() => {
    return `@transition ${transEffect} [direction=${transDirection},duration=${Math.max(100, Number(transDuration) || 500)}]`;
  }, [transEffect, transDirection, transDuration]);

  const projectPoint = useCallback(
    (mx, my, mz = 0) => {
      if (typeof projectWorldPoint === 'function') {
        const p = projectWorldPoint(mx, my, mz);
        if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return p;
      }
      return projectMapCoordsToStage(mx, my, mapWidth, mapHeight);
    },
    [projectWorldPoint, mapWidth, mapHeight]
  );

  const unprojectPoint = useCallback(
    (stageX, stageY, rect) => {
      if (typeof unprojectStagePoint === 'function') {
        const pt = unprojectStagePoint(stageX, stageY, rect);
        if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) return pt;
      }
      return unprojectStageToMapCoords(stageX, stageY, mapWidth, mapHeight);
    },
    [unprojectStagePoint, mapWidth, mapHeight]
  );

  const handleStageClick = useCallback(
    e => {
      if (playing || (toolMode !== 'path' && toolMode !== 'rail')) return;
      if (e.target.closest?.('[data-director-control]')) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const stageX = ((e.clientX - rect.left) / rect.width) * 100;
      const stageY = ((e.clientY - rect.top) / rect.height) * 100;
      const mapPt = unprojectPoint(stageX, stageY, rect);
      setDraftPoints(prev => [...prev, { ...mapPt, stageX, stageY }]);
    },
    [playing, toolMode, unprojectPoint]
  );

  const handleCameraPointerDown = useCallback(
    e => {
      if (playing || toolMode === 'path' || toolMode === 'rail') return;
      if (!isLive && toolMode !== 'camera') return;
      if (e.target.closest?.('[data-director-control]')) return;
      e.preventDefault();
      e.stopPropagation();
      const mode =
        e.shiftKey || e.altKey || e.button === 1 || e.button === 2 || !isLive ? 'pan' : 'orbit';
      // In Diorama view, stage drag orbits/pans the Diorama view so you can inspect the scene;
      // in Game Cam view, stage drag directly orbits/pans the Cutscene Camera!
      const targetDiorama =
        isLive && hasWebGLMap && isDiorama && typeof onDioramaCameraChange === 'function';
      camDragRef.current = {
        mode,
        targetDiorama,
        lastX: e.clientX,
        lastY: e.clientY,
      };
      setCamDragging(true);
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    [playing, toolMode, isLive, hasWebGLMap, isDiorama, onDioramaCameraChange]
  );

  const handlePointerMove = useCallback(
    e => {
      if (playing) return;
      if (camDragRef.current) {
        const dx = e.clientX - camDragRef.current.lastX;
        const dy = e.clientY - camDragRef.current.lastY;
        camDragRef.current.lastX = e.clientX;
        camDragRef.current.lastY = e.clientY;
        const applyFn = camDragRef.current.targetDiorama ? updateDiorama : updateCamera;
        if (camDragRef.current.mode === 'orbit' && isLive) {
          applyFn(prev => {
            const nextYaw = ((prev.yaw || 0) - dx * 0.45 + 360) % 360;
            const curPitch = Number.isFinite(prev.pitch) ? prev.pitch : 42;
            const nextPitch = Math.max(5, Math.min(82, curPitch + dy * 0.35));
            return { ...prev, yaw: Math.round(nextYaw), pitch: Math.round(nextPitch) };
          });
        } else {
          applyFn(prev => {
            if (isLive) {
              const curX = Number.isFinite(prev.focusX) ? prev.focusX : mapWidth / 2;
              const curY = Number.isFinite(prev.focusY) ? prev.focusY : mapHeight / 2;
              const yawRad = ((prev.yaw || 0) * Math.PI) / 180;
              const rightX = Math.cos(yawRad);
              const rightY = -Math.sin(yawRad);
              const downX = Math.sin(yawRad);
              const downY = Math.cos(yawRad);
              const nextX = Math.max(
                -4,
                Math.min(mapWidth + 4, curX - (rightX * dx + downX * dy) * 0.04)
              );
              const nextY = Math.max(
                -4,
                Math.min(mapHeight + 4, curY - (rightY * dx + downY * dy) * 0.04)
              );
              return {
                ...prev,
                focusX: Math.round(nextX * 10) / 10,
                focusY: Math.round(nextY * 10) / 10,
              };
            }
            return {
              ...prev,
              x: Math.max(-240, Math.min(240, (prev.x || 0) + dx)),
              y: Math.max(-180, Math.min(180, (prev.y || 0) + dy)),
            };
          });
        }
        return;
      }
      if (draggingCamTarget) {
        const rect = e.currentTarget.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const stageX = Math.max(4, Math.min(96, ((e.clientX - rect.left) / rect.width) * 100));
        const stageY = Math.max(8, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100));
        const mapPt = unprojectPoint(stageX, stageY, rect);
        updateCamera(prev => ({
          ...prev,
          focusX: Math.round(mapPt.x * 10) / 10,
          focusY: Math.round(mapPt.y * 10) / 10,
        }));
        return;
      }
      if (!draggingActorId) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const stageX = Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100));
      const stageY = Math.max(10, Math.min(85, ((e.clientY - rect.top) / rect.height) * 100));
      const mapPt = unprojectPoint(stageX, stageY, rect);
      onMoveActor?.(draggingActorId, { ...mapPt, stageX, stageY, commit: false });
    },
    [
      playing,
      isLive,
      updateCamera,
      updateDiorama,
      draggingCamTarget,
      draggingActorId,
      mapWidth,
      mapHeight,
      unprojectPoint,
      onMoveActor,
    ]
  );

  const handlePointerUp = useCallback(
    e => {
      if (camDragRef.current) {
        camDragRef.current = null;
        setCamDragging(false);
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        return;
      }
      if (draggingCamTarget) {
        setDraggingCamTarget(false);
        return;
      }
      if (!draggingActorId) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width && rect.height) {
        const stageX = Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100));
        const stageY = Math.max(10, Math.min(85, ((e.clientY - rect.top) / rect.height) * 100));
        const mapPt = unprojectPoint(stageX, stageY, rect);
        onMoveActor?.(draggingActorId, { ...mapPt, stageX, stageY, commit: true });
      }
      setDraggingActorId(null);
    },
    [draggingCamTarget, draggingActorId, unprojectPoint, onMoveActor]
  );

  const handleWheel = useCallback(
    e => {
      if (playing) return;
      if (!isLive && toolMode !== 'camera') return;
      if (e.target.closest?.('[data-director-control]')) return;
      e.preventDefault();
      const targetDiorama =
        isLive && hasWebGLMap && isDiorama && typeof onDioramaCameraChange === 'function';
      zoomCamera(e.deltaY > 0 ? 1.5 : -1.5, targetDiorama);
    },
    [playing, toolMode, zoomCamera, isLive, hasWebGLMap, isDiorama, onDioramaCameraChange]
  );

  const handleApplyDraft = useCallback(() => {
    if (draftPoints.length < 2 || typeof onInsertDirective !== 'function') return;
    if (toolMode === 'path') {
      const ptsStr = draftPoints.map(p => `(${p.x},${p.y})`).join(' ');
      onInsertDirective(
        `@sprite ${activeActorId} path ${ptsStr} [duration=${pathDuration},ease=${pathEase}]`
      );
    } else if (toolMode === 'rail') {
      const ptsStr = draftPoints.map(p => `(${p.x},${p.y},0)`).join(' ');
      onInsertDirective(
        `@camera rail ${ptsStr} [duration=${pathDuration},distance=${camDistance},yaw=${camYaw},pitch=${camPitch}]`
      );
    }
    setDraftPoints([]);
    setToolMode('select');
  }, [
    draftPoints,
    onInsertDirective,
    toolMode,
    activeActorId,
    pathDuration,
    pathEase,
    camDistance,
    camYaw,
    camPitch,
  ]);

  // Build SVG polyline string by sampling Catmull-Rom spline in 3D-projected stage percentage coords
  const buildSplineSvgPoints = useCallback(
    (waypoints, ease = 'smoothstep') => {
      if (!Array.isArray(waypoints) || waypoints.length < 2) return '';
      const samples = Math.max(12, waypoints.length * 10);
      const pts = [];
      for (let i = 0; i <= samples; i++) {
        const pt = sampleMovementPath(waypoints, i / samples, ease);
        const proj = projectPoint(pt.x, pt.y, pt.z ?? 0);
        pts.push(`${proj.x},${proj.y}`);
      }
      return pts.join(' ');
    },
    [projectPoint]
  );

  const fxBadges = useMemo(() => {
    const badges = [];
    if (atmosphere?.preset) badges.push(`atm:${atmosphere.preset}`);
    if (atmosphere?.skybox) badges.push(`sky:${atmosphere.skybox}`);
    if (atmosphere?.fogEnabled) badges.push('fog');
    if (postProcessing?.bloom?.enabled) {
      badges.push(`bloom:${postProcessing.bloom.intensity ?? 0.8}`);
    }
    if (postProcessing?.focal?.enabled) badges.push('dof');
    const fxKeys = Object.keys(postProcessing?.effects || {});
    if (fxKeys.length > 0) badges.push(`fx:${fxKeys.join(',')}`);
    if (lightsCount > 0) badges.push(`${lightsCount}L`);
    return badges;
  }, [atmosphere, postProcessing, lightsCount]);

  const showFrustum = Boolean(
    !playing &&
    gizmosVisible &&
    isLive &&
    isDiorama &&
    projectedFrustum?.eye &&
    projectedFrustum?.farCorners?.length === 4
  );

  const interactiveCapture =
    isLive &&
    !playing &&
    (toolMode === 'path' || toolMode === 'rail' || Boolean(draggingActorId) || draggingCamTarget);
  const cameraCapture = !playing && toolMode === 'camera';
  const directlyNavigable = !playing && isLive && !interactiveCapture;

  return (
    <div
      ref={overlayRef}
      data-stage-navigable={directlyNavigable ? 'true' : 'false'}
      className={`cutscene-director-overlay${interactiveCapture ? ' is-capturing' : ''}${
        cameraCapture ? ' is-camera-mode' : ''
      }${directlyNavigable ? ' is-navigable' : ''}${camDragging ? ' is-panning' : ''}`}
      onClick={handleStageClick}
      onPointerDown={handleCameraPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => {
        if (draggingActorId) setDraggingActorId(null);
        if (draggingCamTarget) setDraggingCamTarget(false);
      }}
      onWheel={handleWheel}
      onContextMenu={e => {
        if (toolMode === 'camera' || directlyNavigable) e.preventDefault();
      }}
    >
      {/* Compact Director Toolbar — always accessible when not playing */}
      {!playing && (
        <div
          className="cutscene-director__bar"
          data-director-control="true"
          data-player-control="true"
        >
          {!isLive && onInsertDirective && (
            <button
              type="button"
              className="cutscene-director__btn cutscene-director__btn--apply"
              onClick={() => onInsertDirective('@mode live\n@backdrop none')}
              title="Insert @mode live to preview the 2.5HD live diorama stage"
            >
              <Video size={11} /> Enable Live 2.5HD
            </button>
          )}

          {/* Diorama vs Game Cam Perspective Switcher */}
          {isLive && hasWebGLMap && onChangeViewPerspective && (
            <div
              className="cutscene-director__view-toggle"
              role="group"
              aria-label="Stage view perspective"
            >
              <button
                type="button"
                className={`cutscene-director__view-btn${viewPerspective === 'diorama' ? ' is-active' : ''}`}
                aria-pressed={viewPerspective === 'diorama'}
                onClick={() => onChangeViewPerspective('diorama')}
                title="Diorama overview: see camera rig, 3D frustum, paths & drag actors"
              >
                <Box size={11} /> Diorama
              </button>
              <button
                type="button"
                className={`cutscene-director__view-btn${viewPerspective === 'game' ? ' is-active' : ''}`}
                aria-pressed={viewPerspective === 'game'}
                onClick={() => onChangeViewPerspective('game')}
                title="Game Camera view: look through the exact in-game cutscene lens"
              >
                <Film size={11} /> Game Cam
              </button>
            </div>
          )}

          {onCameraChange && (
            <button
              type="button"
              className={`cutscene-director__btn${toolMode === 'camera' ? ' is-active' : ''}`}
              onClick={() => {
                setToolMode(m => (m === 'camera' ? 'select' : 'camera'));
                setDraftPoints([]);
              }}
              aria-pressed={toolMode === 'camera'}
              title="Interactive Camera controls (presets, orbit, move, zoom, roll & keyframe)"
            >
              <Camera size={11} /> Camera
            </button>
          )}

          {(onInsertDirective || onPreviewTransition) && (
            <button
              type="button"
              className={`cutscene-director__btn${toolMode === 'transition' ? ' is-active' : ''}`}
              onClick={() => {
                setToolMode(m => (m === 'transition' ? 'select' : 'transition'));
                setDraftPoints([]);
              }}
              aria-pressed={toolMode === 'transition'}
              title="Quick-apply & preview screen transitions"
            >
              <Sparkles size={11} /> Transition
            </button>
          )}

          {isLive && (
            <button
              type="button"
              className={`cutscene-director__btn${gizmosVisible ? ' is-active' : ''}`}
              onClick={() => setGizmosVisible(v => !v)}
              title="Toggle camera frustum, movement & path gizmos"
            >
              {gizmosVisible ? <Eye size={11} /> : <EyeOff size={11} />}
              Gizmos
            </button>
          )}

          {isLive && gizmosVisible && onInsertDirective && (
            <>
              <button
                type="button"
                className={`cutscene-director__btn${toolMode === 'select' ? ' is-active' : ''}`}
                onClick={() => {
                  setToolMode('select');
                  setDraftPoints([]);
                }}
                title="Drag actors or camera target to reposition"
              >
                <Move size={11} /> Drag
              </button>
              <button
                type="button"
                className={`cutscene-director__btn${toolMode === 'path' ? ' is-active' : ''}`}
                onClick={() => {
                  setToolMode('path');
                  setDraftPoints([]);
                }}
                title="Click stage to plot actor spline path"
              >
                <Route size={11} /> Plot Path
              </button>
              <button
                type="button"
                className={`cutscene-director__btn${toolMode === 'rail' ? ' is-active' : ''}`}
                onClick={() => {
                  setToolMode('rail');
                  setDraftPoints([]);
                }}
                title="Click stage to plot camera rail"
              >
                <Video size={11} /> Cam Rail
              </button>
            </>
          )}

          {(toolMode === 'path' || toolMode === 'rail') && (
            <div className="cutscene-director__draft-controls">
              {toolMode === 'path' && (
                <>
                  <select
                    aria-label="Path actor"
                    value={activeActorId}
                    onChange={e => setSelectedActorId(e.target.value)}
                    className="cutscene-director__select"
                  >
                    {actorIds.map(id => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Path easing"
                    value={pathEase}
                    onChange={e => setPathEase(e.target.value)}
                    className="cutscene-director__select"
                  >
                    {EASE_OPTIONS.map(opt => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </>
              )}
              <input
                type="number"
                aria-label="Duration ms"
                min={100}
                max={10000}
                step={100}
                value={pathDuration}
                onChange={e => setPathDuration(Math.max(100, Number(e.target.value) || 1200))}
                className="cutscene-director__num"
                title="Duration (ms)"
              />
              <span className="cutscene-director__hint">
                {draftPoints.length < 2
                  ? `Click ${2 - draftPoints.length}+ pts`
                  : `${draftPoints.length} pts`}
              </span>
              <button
                type="button"
                className="cutscene-director__btn cutscene-director__btn--apply"
                disabled={draftPoints.length < 2}
                onClick={handleApplyDraft}
              >
                <Check size={11} /> Apply
              </button>
              <button
                type="button"
                className="cutscene-director__btn"
                onClick={() => setDraftPoints([])}
                title="Clear draft waypoints"
              >
                <Trash2 size={11} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Interactive Camera Movement, Shot Presets, Orbit, Zoom & Roll Controls */}
      {!playing && toolMode === 'camera' && onCameraChange && (
        <CutsceneCameraPanel
          isLive={isLive}
          hasWebGLMap={hasWebGLMap}
          isDiorama={isDiorama}
          camDistance={camDistance}
          camYaw={camYaw}
          camPitch={camPitch}
          camRoll={camRoll}
          camDuration={camDuration}
          setCamDuration={setCamDuration}
          applyShotPreset={applyShotPreset}
          onResetDioramaCamera={onResetDioramaCamera}
          nudgeCamera={nudgeCamera}
          zoomCamera={zoomCamera}
          updateCamera={updateCamera}
          onResetCamera={onResetCamera}
          selectedIsCamera={selectedIsCamera}
          onUpdateSelectedDirective={onUpdateSelectedDirective}
          handleUpdateCameraCue={handleUpdateCameraCue}
          onInsertDirective={onInsertDirective}
          handleInsertCameraKeyframe={handleInsertCameraKeyframe}
        />
      )}

      {/* Quick-Apply Transition Controls */}
      {!playing && toolMode === 'transition' && (
        <CutsceneTransitionPanel
          transEffect={transEffect}
          setTransEffect={setTransEffect}
          transDirection={transDirection}
          setTransDirection={setTransDirection}
          transDuration={transDuration}
          setTransDuration={setTransDuration}
          onPreviewTransition={onPreviewTransition}
          selectedIsTransition={selectedIsTransition}
          onUpdateSelectedDirective={onUpdateSelectedDirective}
          onInsertDirective={onInsertDirective}
          buildTransitionDirective={buildTransitionDirective}
        />
      )}

      {/* Subtle viewport navigation shortcut hint */}
      {!playing && isLive && (
        <div className="cutscene-director__shortcut-hint" aria-hidden="true">
          Scroll: Zoom · Drag: Orbit · Shift/Right-Drag: Pan · WASD/QE/RF/± · C: Cam · Space: Play
        </div>
      )}

      {/* Live Camera Telemetry & FX Status Chips */}
      {!playing && (
        <div className="cutscene-director__fx-chips" data-director-control="true">
          {isLive && (
            <span
              className="cutscene-director__fx-chip cutscene-director__fx-chip--cam"
              aria-label="Cutscene camera telemetry"
            >
              CAM ({camFocusX},{camFocusY}) · d={camDistance} · y={camYaw}° · p={camPitch}°
              {camRoll !== 0 ? ` · r=${camRoll}°` : ''} · fov={cutsceneCameraWorld?.fov ?? 45}°
            </span>
          )}
          {fxBadges.map(b => (
            <span key={b} className="cutscene-director__fx-chip">
              {b}
            </span>
          ))}
        </div>
      )}

      {/* SVG 3D Camera Frustum, Spline Paths & Camera Rails */}
      {gizmosVisible && !playing && (
        <svg
          className="cutscene-director__svg"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {/* 3D Cutscene Camera Rig & Frustum Pyramid (visible in Diorama View) */}
          {showFrustum && <CutsceneFrustumSvg projectedFrustum={projectedFrustum} />}

          {/* Existing authored actor paths */}
          {Object.entries(actorPaths || {}).map(([actorId, info]) => {
            const pts = buildSplineSvgPoints(info?.waypoints, info?.ease);
            if (!pts) return null;
            return (
              <g key={`path-${actorId}`}>
                <polyline points={pts} className="cutscene-director__path-line" />
                {(info?.waypoints || []).map((wp, idx) => {
                  const p = projectPoint(wp.x, wp.y, wp.z ?? 0);
                  return (
                    <circle
                      key={`wp-${actorId}-${idx}`}
                      cx={p.x}
                      cy={p.y}
                      r="1.05"
                      className="cutscene-director__path-node"
                    />
                  );
                })}
              </g>
            );
          })}

          {/* Existing authored camera rail */}
          {cameraRail?.waypoints?.length >= 2 && (
            <g>
              <polyline
                points={buildSplineSvgPoints(cameraRail.waypoints, 'smoothstep')}
                className="cutscene-director__rail-line"
              />
              {cameraRail.waypoints.map((wp, idx) => {
                const p = projectPoint(wp.x, wp.y, wp.z ?? 0);
                return (
                  <rect
                    key={`cam-${idx}`}
                    x={p.x - 1}
                    y={p.y - 1}
                    width="2"
                    height="2"
                    className="cutscene-director__rail-node"
                  />
                );
              })}
            </g>
          )}

          {/* Active draft path / rail */}
          {draftPoints.length >= 2 && (
            <polyline
              points={buildSplineSvgPoints(
                draftPoints,
                toolMode === 'path' ? pathEase : 'smoothstep'
              )}
              className={
                toolMode === 'rail'
                  ? 'cutscene-director__draft-line--rail'
                  : 'cutscene-director__draft-line--path'
              }
            />
          )}
          {draftPoints.map((pt, idx) => {
            const p = projectPoint(pt.x, pt.y, pt.z ?? 0);
            return (
              <circle
                key={`draft-${idx}`}
                cx={p.x}
                cy={p.y}
                r="1.35"
                className={
                  toolMode === 'rail'
                    ? 'cutscene-director__draft-node--rail'
                    : 'cutscene-director__draft-node--path'
                }
              />
            );
          })}
        </svg>
      )}

      {/* Diorama Camera Body Badge + Draggable Look-At Target Reticle */}
      {showFrustum && (
        <div className="cutscene-director__handles">
          {isFinitePoint(projectedFrustum.eye) && (
            <div
              className="cutscene-director__cam-badge"
              style={{
                left: `${Math.max(4, Math.min(96, projectedFrustum.eye.x))}%`,
                top: `${Math.max(8, Math.min(92, projectedFrustum.eye.y))}%`,
              }}
              title="Cutscene Camera position"
            >
              <Camera size={10} aria-hidden="true" />
              <span>CAM</span>
            </div>
          )}
          {isFinitePoint(projectedFrustum.target) && onCameraChange && (
            <button
              type="button"
              data-director-control="true"
              data-player-control="true"
              aria-label="Drag cutscene camera target"
              className={`cutscene-director__cam-target-handle${draggingCamTarget ? ' is-dragging' : ''}`}
              style={{
                left: `${Math.max(4, Math.min(96, projectedFrustum.target.x))}%`,
                top: `${Math.max(8, Math.min(92, projectedFrustum.target.y))}%`,
              }}
              title={`Drag to aim cutscene camera target (${camFocusX}, ${camFocusY})`}
              onPointerDown={e => {
                e.stopPropagation();
                setDraggingCamTarget(true);
              }}
            >
              <Crosshair size={11} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Draggable Actor Handles in Select Mode */}
      {gizmosVisible && !playing && toolMode === 'select' && onMoveActor && (
        <div className="cutscene-director__handles">
          {Object.values(actors || {}).map(actor => {
            const pos =
              Number.isFinite(actor.mapX) && Number.isFinite(actor.mapY)
                ? projectPoint(actor.mapX, actor.mapY, actor.mapZ ?? 0)
                : { x: actor.x, y: actor.y };
            return (
              <button
                key={`handle-${actor.id}`}
                type="button"
                data-director-control="true"
                data-player-control="true"
                className={`cutscene-director__actor-handle${draggingActorId === actor.id ? ' is-dragging' : ''}`}
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                title={`Drag to move ${actor.id} (${actor.mapX ?? '?'}, ${actor.mapY ?? '?'})`}
                onPointerDown={e => {
                  e.stopPropagation();
                  setSelectedActorId(actor.id);
                  setDraggingActorId(actor.id);
                }}
              >
                <Crosshair size={10} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
