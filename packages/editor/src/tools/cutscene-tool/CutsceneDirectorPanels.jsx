/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  Check,
  Minus,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';

// Matches CameraManager.js pitch convention: 5° = steep top-down, 42° = isometric, 68° = low dramatic.
export const CAMERA_SHOT_PRESETS = Object.freeze([
  { id: 'wide', label: 'Wide', distance: 20, pitch: 36, roll: 0 },
  { id: 'medium', label: 'Medium', distance: 13, pitch: 46, roll: 0 },
  { id: 'closeup', label: 'Close-Up', distance: 7.5, pitch: 58, roll: 0 },
  { id: 'low', label: 'Low', distance: 10, pitch: 68, roll: 0 },
  { id: 'topdown', label: 'Top-Down', distance: 20, pitch: 14, roll: 0 },
  { id: 'dutch', label: 'Dutch', distance: 10.5, pitch: 52, roll: 12 },
]);

export const QUICK_TRANSITIONS = Object.freeze([
  { id: 'fade_out', label: 'Fade Out', effect: 'fade_out', direction: 'out' },
  { id: 'fade_in', label: 'Fade In', effect: 'fade_in', direction: 'in' },
  { id: 'bayer_fade', label: 'Bayer', effect: 'bayer_fade', direction: 'out' },
  { id: 'iris_wipe', label: 'Iris', effect: 'iris_wipe', direction: 'out' },
  { id: 'diamond_wipe', label: 'Diamond', effect: 'diamond_wipe', direction: 'out' },
  { id: 'wipe', label: 'Wipe', effect: 'wipe', direction: 'out' },
  { id: 'battle_shatter', label: 'Shatter', effect: 'battle_shatter', direction: 'out' },
  { id: 'white_out', label: 'White Out', effect: 'white_out', direction: 'out' },
]);

/**
 * Interactive Camera Movement, Shot Presets, Orbit, Zoom & Roll Panel
 * for CutsceneStageOverlay.
 */
export function CutsceneCameraPanel({
  isLive,
  hasWebGLMap,
  isDiorama,
  camDistance,
  camYaw,
  camPitch,
  camRoll,
  camDuration,
  setCamDuration,
  applyShotPreset,
  onResetDioramaCamera,
  nudgeCamera,
  zoomCamera,
  updateCamera,
  onResetCamera,
  selectedIsCamera,
  onUpdateSelectedDirective,
  handleUpdateCameraCue,
  onInsertDirective,
  handleInsertCameraKeyframe,
}) {
  return (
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
  );
}

/**
 * Quick-Apply Screen Transition Controls Panel for CutsceneStageOverlay.
 */
export function CutsceneTransitionPanel({
  transEffect,
  setTransEffect,
  transDirection,
  setTransDirection,
  transDuration,
  setTransDuration,
  onPreviewTransition,
  selectedIsTransition,
  onUpdateSelectedDirective,
  onInsertDirective,
  buildTransitionDirective,
}) {
  return (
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
  );
}
