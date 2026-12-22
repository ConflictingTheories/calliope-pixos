import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  Camera,
  Check,
  Crosshair,
  Eye,
  EyeOff,
  Film,
  Minus,
  Move,
  Play,
  Plus,
  RotateCcw,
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
import './CutsceneStageOverlay.css';

const EASE_OPTIONS = ['smoothstep', 'linear', 'quadOut', 'quadIn', 'quadInOut'];

// Matches CameraManager.js pitch convention: 5° = steep top-down, 42° = isometric, 68° = low dramatic.
const CAMERA_SHOT_PRESETS = Object.freeze([
  { id: 'wide', label: 'Wide', distance: 20, pitch: 36, roll: 0 },
  { id: 'medium', label: 'Medium', distance: 13, pitch: 46, roll: 0 },
  { id: 'closeup', label: 'Close-Up', distance: 7.5, pitch: 58, roll: 0 },
  { id: 'low', label: 'Low', distance: 10, pitch: 68, roll: 0 },
  { id: 'topdown', label: 'Top-Down', distance: 20, pitch: 14, roll: 0 },
  { id: 'dutch', label: 'Dutch', distance: 10.5, pitch: 52, roll: 12 },
]);

const QUICK_TRANSITIONS = Object.freeze([
  { id: 'fade_out', label: 'Fade Out', effect: 'fade_out', direction: 'out' },
  { id: 'fade_in', label: 'Fade In', effect: 'fade_in', direction: 'in' },
  { id: 'bayer_fade', label: 'Bayer', effect: 'bayer_fade', direction: 'out' },
  { id: 'iris_wipe', label: 'Iris', effect: 'iris_wipe', direction: 'out' },
  { id: 'diamond_wipe', label: 'Diamond', effect: 'diamond_wipe', direction: 'out' },
  { id: 'wipe', label: 'Wipe', effect: 'wipe', direction: 'out' },
  { id: 'battle_shatter', label: 'Shatter', effect: 'battle_shatter', direction: 'out' },
  { id: 'white_out', label: 'White Out', effect: 'white_out', direction: 'out' },
]);

function isFinitePoint(pt) {
  return Boolean(pt && Number.isFinite(pt.x) && Number.isFinite(pt.y));
}

function pointsToSvgString(pts) {
  return pts
    .filter(isFinitePoint)
    .map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
    .join(' ');
}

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
        <div
          className="cutscene-director__cam-panel"
          data-director-control="true"
          data-player-control="true"
          aria-label="Camera controls"
        >
          <div className="cutscene-director__cam-row">
            <span className="cutscene-director__cam-label">Shots</span>
            {CAMERA_SHOT_PRESETS.map(preset => (
              <button
                key={preset.id}
                type="button"
                className="cutscene-director__preset-chip"
                onClick={() => applyShotPreset(preset)}
                title={`${preset.label} (dist=${preset.distance}, pitch=${preset.pitch}°, roll=${preset.roll}°)`}
              >
                {preset.label}
              </button>
            ))}
            {isLive && hasWebGLMap && isDiorama && onResetDioramaCamera && (
              <button
                type="button"
                className="cutscene-director__btn"
                onClick={onResetDioramaCamera}
                title="Reset Diorama overview orbit"
              >
                <Box size={10} /> Reset View
              </button>
            )}
          </div>

          <div className="cutscene-director__cam-row">
            <div className="cutscene-director__cam-group" role="group" aria-label="Move camera">
              <span className="cutscene-director__cam-label">Aim</span>
              <button
                type="button"
                className="cutscene-director__cam-nudge"
                onClick={() => nudgeCamera(-1, 0)}
                aria-label="Move camera left"
                title="Move camera target left"
              >
                <ArrowLeft size={11} />
              </button>
              <button
                type="button"
                className="cutscene-director__cam-nudge"
                onClick={() => nudgeCamera(0, -1)}
                aria-label="Move camera up"
                title="Move camera target up"
              >
                <ArrowUp size={11} />
              </button>
              <button
                type="button"
                className="cutscene-director__cam-nudge"
                onClick={() => nudgeCamera(0, 1)}
                aria-label="Move camera down"
                title="Move camera target down"
              >
                <ArrowDown size={11} />
              </button>
              <button
                type="button"
                className="cutscene-director__cam-nudge"
                onClick={() => nudgeCamera(1, 0)}
                aria-label="Move camera right"
                title="Move camera target right"
              >
                <ArrowRight size={11} />
              </button>
            </div>

            <div className="cutscene-director__cam-group" role="group" aria-label="Zoom camera">
              <span className="cutscene-director__cam-label">Dist</span>
              <button
                type="button"
                className="cutscene-director__cam-nudge"
                onClick={() => zoomCamera(2, false)}
                aria-label="Zoom out"
                title="Pull cutscene camera farther"
              >
                <Minus size={11} />
              </button>
              <span className="cutscene-director__cam-val">{camDistance}</span>
              <button
                type="button"
                className="cutscene-director__cam-nudge"
                onClick={() => zoomCamera(-2, false)}
                aria-label="Zoom in"
                title="Push cutscene camera closer"
              >
                <Plus size={11} />
              </button>
            </div>

            {isLive && (
              <>
                <label className="cutscene-director__cam-group">
                  <span className="cutscene-director__cam-label">Yaw</span>
                  <input
                    type="range"
                    aria-label="Camera yaw"
                    className="cutscene-director__cam-slider"
                    min={-180}
                    max={180}
                    step={1}
                    value={camYaw > 180 ? camYaw - 360 : camYaw}
                    onChange={e => updateCamera({ yaw: Number(e.target.value) })}
                  />
                  <span className="cutscene-director__cam-val">
                    {camYaw > 180 ? camYaw - 360 : camYaw}°
                  </span>
                </label>

                <label className="cutscene-director__cam-group">
                  <span className="cutscene-director__cam-label">Pitch</span>
                  <input
                    type="range"
                    aria-label="Camera pitch"
                    className="cutscene-director__cam-slider"
                    min={5}
                    max={82}
                    step={1}
                    value={camPitch}
                    onChange={e => updateCamera({ pitch: Number(e.target.value) })}
                  />
                  <span className="cutscene-director__cam-val">{camPitch}°</span>
                </label>
              </>
            )}

            <label className="cutscene-director__cam-group">
              <span className="cutscene-director__cam-label">Roll</span>
              <input
                type="range"
                aria-label="Camera roll"
                className="cutscene-director__cam-slider"
                min={-45}
                max={45}
                step={1}
                value={camRoll}
                onChange={e => {
                  const deg = Number(e.target.value);
                  updateCamera({ roll: deg, rotate: deg });
                }}
              />
              <span className="cutscene-director__cam-val">{camRoll}°</span>
            </label>

            <label className="cutscene-director__cam-group">
              <span className="cutscene-director__cam-label">ms</span>
              <input
                type="number"
                aria-label="Camera transition duration ms"
                className="cutscene-director__num"
                min={0}
                max={10000}
                step={50}
                value={camDuration}
                onChange={e => setCamDuration(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>

            {onResetCamera && (
              <button
                type="button"
                className="cutscene-director__btn"
                onClick={onResetCamera}
                title="Reset cutscene camera position, orbit, zoom, and roll"
              >
                <RotateCcw size={11} /> Reset
              </button>
            )}
            {selectedIsCamera && onUpdateSelectedDirective && (
              <button
                type="button"
                className="cutscene-director__btn cutscene-director__btn--update"
                onClick={handleUpdateCameraCue}
                title="Overwrite the currently selected @camera cue with this view"
              >
                <Check size={11} /> Update Cue
              </button>
            )}
            {onInsertDirective && (
              <button
                type="button"
                className="cutscene-director__btn cutscene-director__btn--apply"
                onClick={handleInsertCameraKeyframe}
                title="Insert @camera keyframe for current view into script"
              >
                <Plus size={11} /> Keyframe
              </button>
            )}
          </div>
        </div>
      )}

      {/* Quick-Apply Transition Controls */}
      {!playing && toolMode === 'transition' && (
        <div
          className="cutscene-director__cam-panel"
          data-director-control="true"
          data-player-control="true"
          aria-label="Transition controls"
        >
          <div className="cutscene-director__cam-row">
            <span className="cutscene-director__cam-label">Effect</span>
            {QUICK_TRANSITIONS.map(t => (
              <button
                key={t.id}
                type="button"
                className={`cutscene-director__preset-chip${transEffect === t.effect ? ' is-active' : ''}`}
                onClick={() => {
                  setTransEffect(t.effect);
                  setTransDirection(t.direction);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="cutscene-director__cam-row">
            <div
              className="cutscene-director__cam-group"
              role="group"
              aria-label="Transition direction"
            >
              <span className="cutscene-director__cam-label">Dir</span>
              <button
                type="button"
                className={`cutscene-director__preset-chip${transDirection === 'out' ? ' is-active' : ''}`}
                onClick={() => setTransDirection('out')}
              >
                Out
              </button>
              <button
                type="button"
                className={`cutscene-director__preset-chip${transDirection === 'in' ? ' is-active' : ''}`}
                onClick={() => setTransDirection('in')}
              >
                In
              </button>
            </div>
            <label className="cutscene-director__cam-group">
              <span className="cutscene-director__cam-label">Duration</span>
              <input
                type="range"
                aria-label="Transition duration ms"
                className="cutscene-director__cam-slider"
                min={100}
                max={2500}
                step={50}
                value={transDuration}
                onChange={e => setTransDuration(Number(e.target.value))}
              />
              <span className="cutscene-director__cam-val">{transDuration}ms</span>
            </label>
            {onPreviewTransition && (
              <button
                type="button"
                className="cutscene-director__btn"
                onClick={() => onPreviewTransition(transEffect, transDirection, transDuration)}
                title="Preview transition live on stage"
              >
                <Play size={11} /> Preview
              </button>
            )}
            {selectedIsTransition && onUpdateSelectedDirective && (
              <button
                type="button"
                className="cutscene-director__btn cutscene-director__btn--update"
                onClick={() => onUpdateSelectedDirective(buildTransitionDirective())}
                title="Update currently selected @transition cue"
              >
                <Check size={11} /> Update Cue
              </button>
            )}
            {onInsertDirective && (
              <button
                type="button"
                className="cutscene-director__btn cutscene-director__btn--apply"
                onClick={() => onInsertDirective(buildTransitionDirective())}
                title="Insert @transition cue into script"
              >
                <Plus size={11} /> Insert
              </button>
            )}
          </div>
        </div>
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
          {showFrustum &&
            (() => {
              const { eye, target, nearCorners, farCorners, groundFootprint, upTip } =
                projectedFrustum;
              const validFar = farCorners.filter(isFinitePoint);
              const validNear = nearCorners.filter(isFinitePoint);
              const validGround = (groundFootprint || []).filter(isFinitePoint);
              const topMid =
                isFinitePoint(farCorners[0]) && isFinitePoint(farCorners[1])
                  ? {
                      x: (farCorners[0].x + farCorners[1].x) * 0.5,
                      y: (farCorners[0].y + farCorners[1].y) * 0.5,
                    }
                  : null;
              return (
                <g data-camera-frustum="true" className="cutscene-director__frustum-group">
                  {/* Ground footprint polygon showing visible terrain area */}
                  {validGround.length === 4 && (
                    <polygon
                      points={pointsToSvgString(validGround)}
                      className="cutscene-director__frustum-ground"
                    />
                  )}

                  {/* Translucent frustum side faces */}
                  {validFar.length === 4 &&
                    [
                      [eye, farCorners[0], farCorners[1]],
                      [eye, farCorners[1], farCorners[2]],
                      [eye, farCorners[2], farCorners[3]],
                      [eye, farCorners[3], farCorners[0]],
                    ].map((tri, idx) => (
                      <polygon
                        key={`fface-${idx}`}
                        points={pointsToSvgString(tri)}
                        className="cutscene-director__frustum-face"
                      />
                    ))}

                  {/* 4 Frustum edge rays from camera eye to far view plane */}
                  {validFar.map((corner, idx) => (
                    <line
                      key={`fray-${idx}`}
                      x1={eye.x}
                      y1={eye.y}
                      x2={corner.x}
                      y2={corner.y}
                      className="cutscene-director__frustum-ray"
                    />
                  ))}

                  {/* Near plane lens quad */}
                  {validNear.length === 4 && (
                    <polygon
                      points={pointsToSvgString(validNear)}
                      className="cutscene-director__frustum-near"
                    />
                  )}

                  {/* Far view-frame rectangle (exact game camera frame) */}
                  {validFar.length === 4 && (
                    <polygon
                      points={pointsToSvgString(validFar)}
                      className="cutscene-director__frustum-frame"
                    />
                  )}

                  {/* Camera UP orientation chevron */}
                  {topMid && isFinitePoint(upTip) && (
                    <polygon
                      points={pointsToSvgString([
                        {
                          x: topMid.x + (farCorners[0].x - topMid.x) * 0.25,
                          y: topMid.y + (farCorners[0].y - topMid.y) * 0.25,
                        },
                        upTip,
                        {
                          x: topMid.x + (farCorners[1].x - topMid.x) * 0.25,
                          y: topMid.y + (farCorners[1].y - topMid.y) * 0.25,
                        },
                      ])}
                      className="cutscene-director__frustum-up"
                    />
                  )}

                  {/* Sightline from camera eye to look-at target */}
                  {isFinitePoint(target) && (
                    <line
                      x1={eye.x}
                      y1={eye.y}
                      x2={target.x}
                      y2={target.y}
                      className="cutscene-director__frustum-sightline"
                    />
                  )}

                  {/* Camera eye node */}
                  <circle
                    cx={eye.x}
                    cy={eye.y}
                    r="1.35"
                    className="cutscene-director__frustum-eye"
                  />
                </g>
              );
            })()}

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
