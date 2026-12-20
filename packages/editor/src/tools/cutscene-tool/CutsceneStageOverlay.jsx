import { useState, useMemo, useCallback } from 'react';
import { Crosshair, Move, Route, Video, Check, Trash2, Eye, EyeOff } from 'lucide-react';
import {
  projectMapCoordsToStage,
  unprojectStageToMapCoords,
  sampleMovementPath,
} from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';
import './CutsceneStageOverlay.css';

const EASE_OPTIONS = ['smoothstep', 'linear', 'quadOut', 'quadIn', 'quadInOut'];

/**
 * Interactive graphical Director Overlay for the CutscenePlayer live 2.5HD stage.
 * Enables visual waypoint path plotting (`@sprite <id> path ...`), camera rail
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
  cameraRail = null,
  atmosphere = null,
  postProcessing = null,
  lightsCount = 0,
  onInsertDirective = null,
  onMoveActor = null,
}) {
  const [gizmosVisible, setGizmosVisible] = useState(true);
  const [toolMode, setToolMode] = useState('select'); // 'select' | 'path' | 'rail'
  const [selectedActorId, setSelectedActorId] = useState('');
  const [draftPoints, setDraftPoints] = useState([]);
  const [pathEase, setPathEase] = useState('smoothstep');
  const [pathDuration, setPathDuration] = useState(1200);
  const [draggingActorId, setDraggingActorId] = useState(null);

  const actorIds = useMemo(() => {
    const ids = Object.keys(actors || {});
    return ids.length > 0 ? ids : ['hero'];
  }, [actors]);

  const activeActorId =
    selectedActorId && actorIds.includes(selectedActorId) ? selectedActorId : actorIds[0];

  const handleStageClick = useCallback(
    e => {
      if (playing || (toolMode !== 'path' && toolMode !== 'rail')) return;
      if (e.target.closest?.('[data-director-control]')) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const stageX = ((e.clientX - rect.left) / rect.width) * 100;
      const stageY = ((e.clientY - rect.top) / rect.height) * 100;
      const mapPt = unprojectStageToMapCoords(stageX, stageY, mapWidth, mapHeight);
      setDraftPoints(prev => [...prev, { ...mapPt, stageX, stageY }]);
    },
    [playing, toolMode, mapWidth, mapHeight]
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

  const handlePointerMove = useCallback(
    e => {
      if (!draggingActorId || playing) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const stageX = Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100));
      const stageY = Math.max(10, Math.min(85, ((e.clientY - rect.top) / rect.height) * 100));
      const mapPt = unprojectStageToMapCoords(stageX, stageY, mapWidth, mapHeight);
      onMoveActor?.(draggingActorId, { ...mapPt, stageX, stageY, commit: false });
    },
    [draggingActorId, playing, mapWidth, mapHeight, onMoveActor]
  );

  const handlePointerUp = useCallback(
    e => {
      if (!draggingActorId) return;
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width && rect.height) {
        const stageX = Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100));
        const stageY = Math.max(10, Math.min(85, ((e.clientY - rect.top) / rect.height) * 100));
        const mapPt = unprojectStageToMapCoords(stageX, stageY, mapWidth, mapHeight);
        onMoveActor?.(draggingActorId, { ...mapPt, stageX, stageY, commit: true });
      }
      setDraggingActorId(null);
    },
    [draggingActorId, mapWidth, mapHeight, onMoveActor]
  );

  // Build SVG polyline string by sampling Catmull-Rom spline in stage percentage coords
  const buildSplineSvgPoints = useCallback(
    (waypoints, ease = 'smoothstep') => {
      if (!Array.isArray(waypoints) || waypoints.length < 2) return '';
      const samples = Math.max(12, waypoints.length * 10);
      const pts = [];
      for (let i = 0; i <= samples; i++) {
        const pt = sampleMovementPath(waypoints, i / samples, ease);
        const proj = projectMapCoordsToStage(pt.x, pt.y, mapWidth, mapHeight);
        pts.push(`${proj.x},${proj.y}`);
      }
      return pts.join(' ');
    },
    [mapWidth, mapHeight]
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

  const isLive = sceneMode === 'live';
  const interactiveCapture =
    isLive && !playing && (toolMode === 'path' || toolMode === 'rail' || Boolean(draggingActorId));

  return (
    <div
      className={`cutscene-director-overlay${interactiveCapture ? ' is-capturing' : ''}`}
      onClick={handleStageClick}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => draggingActorId && setDraggingActorId(null)}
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
                  const p = projectMapCoordsToStage(wp.x, wp.y, mapWidth, mapHeight);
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
                const p = projectMapCoordsToStage(wp.x, wp.y, mapWidth, mapHeight);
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
          {draftPoints.map((pt, idx) => (
            <circle
              key={`draft-${idx}`}
              cx={pt.stageX}
              cy={pt.stageY}
              r="1.35"
              className={
                toolMode === 'rail'
                  ? 'cutscene-director__draft-node--rail'
                  : 'cutscene-director__draft-node--path'
              }
            />
          ))}
        </svg>
      )}

      {/* Draggable Actor Handles in Select Mode */}
      {gizmosVisible && !playing && toolMode === 'select' && onMoveActor && (
        <div className="cutscene-director__handles">
          {Object.values(actors || {}).map(actor => (
            <button
              key={`handle-${actor.id}`}
              type="button"
              data-director-control="true"
              data-player-control="true"
              className={`cutscene-director__actor-handle${draggingActorId === actor.id ? ' is-dragging' : ''}`}
              style={{ left: `${actor.x}%`, top: `${actor.y}%` }}
              title={`Drag to move ${actor.id} (${actor.mapX ?? '?'}, ${actor.mapY ?? '?'})`}
              onPointerDown={e => {
                e.stopPropagation();
                setSelectedActorId(actor.id);
                setDraggingActorId(actor.id);
              }}
            >
              <Crosshair size={10} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
