/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import {
  Box,
  Camera,
  Check,
  Eye,
  EyeOff,
  Film,
  Move,
  Route,
  Sparkles,
  Trash2,
  Video,
} from 'lucide-react';
import { ViewportFrameSwitcher } from '../../shared/components/ViewportFrameSwitcher.jsx';

const EASE_OPTIONS = ['smoothstep', 'linear', 'quadOut', 'quadIn', 'quadInOut'];

export default function CutsceneDirectorBar({
  isLive,
  hasWebGLMap,
  viewPerspective,
  onChangeViewPerspective,
  toolMode,
  setToolMode,
  setDraftPoints,
  draftPoints,
  gizmosVisible,
  setGizmosVisible,
  onInsertDirective,
  onCameraChange,
  onPreviewTransition,
  activeActorId,
  setSelectedActorId,
  actorIds,
  pathEase,
  setPathEase,
  pathDuration,
  setPathDuration,
  handleApplyDraft,
  viewportFrame,
  setViewportFrame,
  showSafeGuides,
  setShowSafeGuides,
}) {
  return (
    <div className="cutscene-director__bar" data-director-control="true" data-player-control="true">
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

      <ViewportFrameSwitcher
        value={viewportFrame}
        onChange={setViewportFrame}
        showSafeGuides={showSafeGuides}
        onToggleSafeGuides={setShowSafeGuides}
        includeFree={false}
        compact
      />
    </div>
  );
}
