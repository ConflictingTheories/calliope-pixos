import { useState, useMemo, useCallback, useRef } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Check,
  Crosshair,
  Eye,
  EyeOff,
  Minus,
  Move,
  Plus,
  RotateCcw,
  Route,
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

/**
 * Interactive graphical Director Overlay for the CutscenePlayer stage.
 * Enables direct camera orbit, pan/movement, zoom, roll (Dutch tilt), keyframe
 * capture, visual waypoint path plotting (`@sprite <id> path ...`), camera rail
 * authoring (`@camera rail ...`), direct actor drag-repositioning, and live
 * atmosphere/post-FX status readout.
 */
export default function CutsceneStageOverlay({
  sceneMode,
  playing,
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
  projectWorldPoint = null,
  unprojectStagePoint = null,
}) {
  const [gizmosVisible, setGizmosVisible] = useState(true);
  const [toolMode, setToolMode] = useState('select'); // 'select' | 'camera' | 'path' | 'rail'
  const [selectedActorId, setSelectedActorId] = useState('');
  const [draftPoints, setDraftPoints] = useState([]);
  const [pathEase, setPathEase] = useState('smoothstep');
  const [pathDuration, setPathDuration] = useState(1200);
  const [draggingActorId, setDraggingActorId] = useState(null);
  const [camDragging, setCamDragging] = useState(false);
  const camDragRef = useRef(null);

  const isLive = sceneMode === 'live';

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
          pitch: null,
          distance: null,
        };
        return typeof updater === 'function' ? updater(base) : { ...base, ...updater };
      });
    },
    [onCameraChange]
  );

  const nudgeCamera = useCallback(
    (dx, dy) => {
      updateCamera(prev => {
        if (isLive) {
          const curX = Number.isFinite(prev.focusX) ? prev.focusX : mapWidth / 2;
          const curY = Number.isFinite(prev.focusY) ? prev.focusY : mapHeight / 2;
          const nextX = Math.max(-4, Math.min(mapWidth + 4, Math.round((curX + dx) * 10) / 10));
          const nextY = Math.max(-4, Math.min(mapHeight + 4, Math.round((curY + dy) * 10) / 10));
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
    [isLive, mapWidth, mapHeight, updateCamera]
  );

  const zoomCamera = useCallback(
    delta => {
      updateCamera(prev => {
        const curDist = Number.isFinite(prev.distance)
          ? prev.distance
          : 18 / Math.max(0.25, prev.scale || 1);
        const nextDist = Math.max(4, Math.min(48, Math.round((curDist + delta) * 10) / 10));
        const nextScale = Math.max(0.5, Math.min(2.5, Math.round((18 / nextDist) * 100) / 100));
        return { ...prev, distance: nextDist, scale: nextScale };
      });
    },
    [updateCamera]
  );

  const handleInsertCameraKeyframe = useCallback(() => {
    if (typeof onInsertDirective !== 'function') return;
    const fx = Number.isFinite(camera?.focusX)
      ? Math.round(camera.focusX * 10) / 10
      : Math.round((mapWidth / 2) * 10) / 10;
    const fy = Number.isFinite(camera?.focusY)
      ? Math.round(camera.focusY * 10) / 10
      : Math.round((mapHeight / 2) * 10) / 10;
    const parts = [
      `x=${fx}`,
      `y=${fy}`,
      `distance=${camDistance}`,
      `yaw=${camYaw}`,
      `pitch=${camPitch}`,
      `duration=450`,
    ];
    if (camRoll !== 0) parts.push(`roll=${camRoll}`);
    const lines = [`@camera focus [${parts.join(',')}]`];
    if (camRoll !== 0) {
      lines.push(`@camera roll ${camRoll} [duration=350]`);
    }
    onInsertDirective(lines.join('\n'));
  }, [onInsertDirective, camera, mapWidth, mapHeight, camDistance, camYaw, camPitch, camRoll]);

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

  const handleApplyDraft = useCallback(() => {
    if (draftPoints.length < 2 || typeof onInsertDirective !== 'function') return;
    if (toolMode === 'path') {
      const ptsStr = draftPoints.map(p => `(${p.x},${p.y})`).join(' ');
      onInsertDirective(
        `@sprite ${activeActorId} path ${ptsStr} [duration=${pathDuration},ease=${pathEase}]`
      );
    } else if (toolMode === 'rail') {
      const ptsStr = draftPoints.map(p => `(${p.x},${p.y},0)`).join(' ');
      onInsertDirective(`@camera rail ${ptsStr} [duration=${pathDuration}]`);
    }
    setDraftPoints([]);
    setToolMode('select');
  }, [draftPoints, onInsertDirective, toolMode, activeActorId, pathDuration, pathEase]);

  const handleCameraPointerDown = useCallback(
    e => {
      if (playing || toolMode !== 'camera') return;
      if (e.target.closest?.('[data-director-control]')) return;
      e.preventDefault();
      e.stopPropagation();
      const mode =
        e.shiftKey || e.altKey || e.button === 1 || e.button === 2 || !isLive ? 'pan' : 'orbit';
      camDragRef.current = {
        mode,
        lastX: e.clientX,
        lastY: e.clientY,
      };
      setCamDragging(true);
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    [playing, toolMode, isLive]
  );

  const handlePointerMove = useCallback(
    e => {
      if (playing) return;
      if (camDragRef.current) {
        const dx = e.clientX - camDragRef.current.lastX;
        const dy = e.clientY - camDragRef.current.lastY;
        camDragRef.current.lastX = e.clientX;
        camDragRef.current.lastY = e.clientY;
        if (camDragRef.current.mode === 'orbit' && isLive) {
          updateCamera(prev => {
            const nextYaw = ((prev.yaw || 0) - dx * 0.45 + 360) % 360;
            const curPitch = Number.isFinite(prev.pitch) ? prev.pitch : 42;
            const nextPitch = Math.max(12, Math.min(80, curPitch + dy * 0.35));
            return { ...prev, yaw: Math.round(nextYaw), pitch: Math.round(nextPitch) };
          });
        } else {
          updateCamera(prev => {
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
    [draggingActorId, unprojectPoint, onMoveActor]
  );

  const handleWheel = useCallback(
    e => {
      if (playing || toolMode !== 'camera') return;
      if (e.target.closest?.('[data-director-control]')) return;
      e.preventDefault();
      zoomCamera(e.deltaY > 0 ? 1.5 : -1.5);
    },
    [playing, toolMode, zoomCamera]
  );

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

  const interactiveCapture =
    isLive && !playing && (toolMode === 'path' || toolMode === 'rail' || Boolean(draggingActorId));
  const cameraCapture = !playing && toolMode === 'camera';

  return (
    <div
      className={`cutscene-director-overlay${interactiveCapture ? ' is-capturing' : ''}${
        cameraCapture ? ' is-camera-mode' : ''
      }${camDragging ? ' is-panning' : ''}`}
      onClick={handleStageClick}
      onPointerDown={handleCameraPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => {
        if (draggingActorId) setDraggingActorId(null);
      }}
      onWheel={handleWheel}
      onContextMenu={e => {
        if (toolMode === 'camera') e.preventDefault();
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
          {onCameraChange && (
            <button
              type="button"
              className={`cutscene-director__btn${toolMode === 'camera' ? ' is-active' : ''}`}
              onClick={() => {
                setToolMode(m => (m === 'camera' ? 'select' : 'camera'));
                setDraftPoints([]);
              }}
              aria-pressed={toolMode === 'camera'}
              title="Interactive Camera controls (orbit, move, zoom, roll & keyframe)"
            >
              <Camera size={11} /> Camera
            </button>
          )}
          {isLive && (
            <button
              type="button"
              className={`cutscene-director__btn${gizmosVisible ? ' is-active' : ''}`}
              onClick={() => setGizmosVisible(v => !v)}
              title="Toggle movement & camera gizmos"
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
                title="Drag actors to reposition"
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

      {/* Interactive Camera Movement, Orbit, Zoom & Roll Controls */}
      {!playing && toolMode === 'camera' && onCameraChange && (
        <div
          className="cutscene-director__cam-panel"
          data-director-control="true"
          data-player-control="true"
          aria-label="Camera controls"
        >
          <div className="cutscene-director__cam-group" role="group" aria-label="Move camera">
            <span className="cutscene-director__cam-label">Move</span>
            <button
              type="button"
              className="cutscene-director__cam-nudge"
              onClick={() => nudgeCamera(-1, 0)}
              aria-label="Move camera left"
              title="Move camera left (or Shift+drag)"
            >
              <ArrowLeft size={11} />
            </button>
            <button
              type="button"
              className="cutscene-director__cam-nudge"
              onClick={() => nudgeCamera(0, -1)}
              aria-label="Move camera up"
              title="Move camera up (or Shift+drag)"
            >
              <ArrowUp size={11} />
            </button>
            <button
              type="button"
              className="cutscene-director__cam-nudge"
              onClick={() => nudgeCamera(0, 1)}
              aria-label="Move camera down"
              title="Move camera down (or Shift+drag)"
            >
              <ArrowDown size={11} />
            </button>
            <button
              type="button"
              className="cutscene-director__cam-nudge"
              onClick={() => nudgeCamera(1, 0)}
              aria-label="Move camera right"
              title="Move camera right (or Shift+drag)"
            >
              <ArrowRight size={11} />
            </button>
          </div>

          <div className="cutscene-director__cam-group" role="group" aria-label="Zoom camera">
            <span className="cutscene-director__cam-label">Zoom</span>
            <button
              type="button"
              className="cutscene-director__cam-nudge"
              onClick={() => zoomCamera(2)}
              aria-label="Zoom out"
              title="Zoom out (scroll down)"
            >
              <Minus size={11} />
            </button>
            <span className="cutscene-director__cam-val">{camDistance}</span>
            <button
              type="button"
              className="cutscene-director__cam-nudge"
              onClick={() => zoomCamera(-2)}
              aria-label="Zoom in"
              title="Zoom in (scroll up)"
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
                  min={12}
                  max={80}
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

          {onResetCamera && (
            <button
              type="button"
              className="cutscene-director__btn"
              onClick={onResetCamera}
              title="Reset camera position, orbit, zoom, and roll"
            >
              <RotateCcw size={11} /> Reset
            </button>
          )}
          {onInsertDirective && (
            <button
              type="button"
              className="cutscene-director__btn cutscene-director__btn--apply"
              onClick={handleInsertCameraKeyframe}
              title="Insert @camera keyframe for current view into script"
            >
              <Check size={11} /> + Keyframe
            </button>
          )}
        </div>
      )}

      {/* Live FX Status Chips */}
      {fxBadges.length > 0 && (
        <div className="cutscene-director__fx-chips" data-director-control="true">
          {fxBadges.map(b => (
            <span key={b} className="cutscene-director__fx-chip">
              {b}
            </span>
          ))}
        </div>
      )}

      {/* SVG Spline Paths & Camera Rails */}
      {gizmosVisible && (
        <svg
          className="cutscene-director__svg"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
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
