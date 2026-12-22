/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useMemo } from 'react';
import { Camera, Crosshair, Play, Sparkles, Sun, User } from 'lucide-react';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import { serializeBracketMeta } from './model/pxcAdapter.js';

const CAMERA_SUBCMDS = ['focus', 'rail', 'zoom', 'pan', 'roll', 'orbit', 'shake', 'reset', 'pop'];
const CAMERA_PRESETS = [
  { label: 'Wide', cmd: '@camera focus [x=10,y=8,distance=20,yaw=0,pitch=36,duration=450]' },
  { label: 'Medium', cmd: '@camera focus [x=10,y=8,distance=13,yaw=0,pitch=46,duration=400]' },
  { label: 'Close-Up', cmd: '@camera zoom 7.5 [pitch=58,duration=350]' },
  { label: 'Low', cmd: '@camera zoom 10 [pitch=68,yaw=18,duration=450]' },
  { label: 'Top-Down', cmd: '@camera zoom 20 [pitch=14,duration=450]' },
  { label: 'Dutch', cmd: '@camera roll 12 [duration=350]' },
];

const TRANSITION_EFFECTS = [
  { id: 'fade_out', label: 'Fade Out', dir: 'out' },
  { id: 'fade_in', label: 'Fade In', dir: 'in' },
  { id: 'bayer_fade', label: 'Bayer', dir: 'out' },
  { id: 'iris_wipe', label: 'Iris', dir: 'out' },
  { id: 'diamond_wipe', label: 'Diamond', dir: 'out' },
  { id: 'wipe', label: 'Wipe', dir: 'out' },
  { id: 'battle_shatter', label: 'Shatter', dir: 'out' },
  { id: 'white_out', label: 'White Out', dir: 'out' },
];

const SPRITE_SUBCMDS = ['walk', 'teleport', 'face', 'animate', 'show', 'hide'];
const FACING_DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const SPRITE_ANIMS = ['idle', 'walk', 'run', 'attack'];
const EASE_LIST = ['smoothstep', 'linear', 'quadOut', 'quadIn', 'quadInOut'];
const ATMOSPHERE_PRESETS = ['day', 'dawn', 'dusk', 'sunset', 'night', 'void'];
const EFFECT_PRESETS = ['flash', 'vignette', 'sepia', 'noir', 'blur', 'clear'];

function numOr(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Structured, frictionless visual cue inspector for SpritzCut action directives
 * (`@camera`, `@transition`, `@sprite`, `@atmosphere`, `@effect`).
 * Synchronizes directly with the raw `.pxc` command string so every tweak
 * previews immediately on the stage.
 */
export default function CutsceneCueInspector({
  command = '',
  onChangeCommand,
  onPreviewTransition = null,
  onCaptureStageCamera = null,
}) {
  const ast = useMemo(() => {
    try {
      const list = parsePxcScript(String(command || '').trim());
      return list?.[0] || null;
    } catch {
      return null;
    }
  }, [command]);

  if (!ast || typeof onChangeCommand !== 'function') return null;

  // =========================================================================
  // @camera Inspector
  // =========================================================================
  if (ast.type === 'camera') {
    const sub = String(ast.subcmd || 'focus').toLowerCase();
    const args = ast.args || {};
    const params = ast.params || [];
    const duration = numOr(args.duration ?? (sub === 'shake' ? params[1] : undefined), 400);
    const distance = numOr(sub === 'zoom' ? (params[0] ?? args.distance) : args.distance, 12);
    const yaw = numOr(sub === 'pan' || sub === 'orbit' ? (params[0] ?? args.yaw) : args.yaw, 0);
    const pitch = numOr(args.pitch, 36);
    const roll = numOr(sub === 'roll' ? (params[0] ?? args.roll) : args.roll, 0);
    const x = numOr(args.x ?? (sub === 'move' ? params[0] : undefined), 10);
    const y = numOr(args.y ?? (sub === 'move' ? params[1] : undefined), 8);
    const intensity = numOr(sub === 'shake' ? (params[0] ?? args.intensity) : args.intensity, 6);

    const emitCamera = (nextSub, overrides = {}) => {
      const s = nextSub || sub;
      const nDur = numOr(overrides.duration ?? duration, 400);
      const nDist = numOr(overrides.distance ?? distance, 12);
      const nYaw = numOr(overrides.yaw ?? yaw, 0);
      const nPitch = numOr(overrides.pitch ?? pitch, 36);
      const nRoll = numOr(overrides.roll ?? roll, 0);
      const nX = numOr(overrides.x ?? x, 10);
      const nY = numOr(overrides.y ?? y, 8);
      const nInt = numOr(overrides.intensity ?? intensity, 6);

      if (s === 'reset' || s === 'pop') {
        onChangeCommand(`@camera ${s} ${nDur}`);
        return;
      }
      if (s === 'shake') {
        onChangeCommand(`@camera shake ${nInt} ${nDur}`);
        return;
      }
      if (s === 'roll') {
        onChangeCommand(`@camera roll ${nRoll} [duration=${nDur}]`);
        return;
      }
      if (s === 'rail' || s === 'spline') {
        const pts = params.length >= 2 ? params.join(' ') : `(${nX},${nY},1) (${nX + 2},${nY},1)`;
        const meta = serializeBracketMeta({
          duration: nDur,
          distance: nDist,
          yaw: nYaw,
          pitch: nPitch,
        });
        onChangeCommand(`@camera rail ${pts} ${meta}`.trim());
        return;
      }
      if (s === 'pan') {
        if (
          args.x !== undefined ||
          args.y !== undefined ||
          overrides.x !== undefined ||
          overrides.y !== undefined
        ) {
          const meta = serializeBracketMeta({ x: nX, y: nY, duration: nDur });
          onChangeCommand(`@camera pan ${meta}`);
        } else {
          onChangeCommand(`@camera pan ${nYaw} [duration=${nDur}]`);
        }
        return;
      }
      if (s === 'zoom') {
        const meta = serializeBracketMeta({
          yaw: nYaw !== 0 ? nYaw : undefined,
          pitch: nPitch,
          duration: nDur,
        });
        onChangeCommand(`@camera zoom ${nDist} ${meta}`.trim());
        return;
      }
      if (s === 'orbit') {
        const meta = serializeBracketMeta({ distance: nDist, duration: nDur });
        onChangeCommand(`@camera orbit ${nYaw} ${nPitch} ${meta}`.trim());
        return;
      }
      const meta = serializeBracketMeta({
        x: nX,
        y: nY,
        distance: nDist,
        yaw: nYaw,
        pitch: nPitch,
        ...(nRoll !== 0 ? { roll: nRoll } : {}),
        duration: nDur,
      });
      onChangeCommand(`@camera focus ${meta}`);
    };

    return (
      <div className="cue-inspector" aria-label="Camera cue inspector">
        <div className="cue-inspector__header">
          <span className="cue-inspector__title">
            <Camera size={12} aria-hidden="true" /> Camera Cue
          </span>
          {onCaptureStageCamera && (
            <button
              type="button"
              className="cue-inspector__action-btn"
              onClick={() => {
                const cam = onCaptureStageCamera();
                if (!cam) return;
                emitCamera('focus', {
                  x: Number.isFinite(cam.focusX) ? Math.round(cam.focusX * 10) / 10 : x,
                  y: Number.isFinite(cam.focusY) ? Math.round(cam.focusY * 10) / 10 : y,
                  distance: Number.isFinite(cam.distance)
                    ? Math.round(cam.distance * 10) / 10
                    : distance,
                  yaw: Math.round(cam.yaw || 0),
                  pitch: Math.round(Number.isFinite(cam.pitch) ? cam.pitch : pitch),
                  roll: Math.round(cam.roll ?? cam.rotate ?? 0),
                });
              }}
              title="Copy the current stage camera framing into this cue"
            >
              <Crosshair size={11} aria-hidden="true" /> Use Stage View
            </button>
          )}
        </div>

        <div className="cue-inspector__chips">
          {CAMERA_SUBCMDS.map(sc => (
            <button
              key={sc}
              type="button"
              className={`cue-inspector__chip${sub === sc ? ' is-active' : ''}`}
              onClick={() => emitCamera(sc)}
            >
              {sc}
            </button>
          ))}
        </div>

        <div className="cue-inspector__chips">
          <span className="cue-inspector__sublabel">Shots:</span>
          {CAMERA_PRESETS.map(p => (
            <button
              key={p.label}
              type="button"
              className="cue-inspector__chip"
              onClick={() => onChangeCommand(p.cmd)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="cue-inspector__grid">
          {(sub === 'focus' ||
            sub === 'move' ||
            (sub === 'pan' && (args.x !== undefined || args.y !== undefined))) && (
            <>
              <label className="cue-inspector__field">
                <span>X</span>
                <input
                  type="number"
                  step="0.5"
                  value={x}
                  onChange={e => emitCamera(sub, { x: Number(e.target.value) })}
                />
              </label>
              <label className="cue-inspector__field">
                <span>Y</span>
                <input
                  type="number"
                  step="0.5"
                  value={y}
                  onChange={e => emitCamera(sub, { y: Number(e.target.value) })}
                />
              </label>
            </>
          )}
          {(sub === 'focus' ||
            sub === 'rail' ||
            sub === 'spline' ||
            sub === 'zoom' ||
            sub === 'orbit') && (
            <label className="cue-inspector__field">
              <span>Dist ({distance})</span>
              <input
                type="range"
                min={4}
                max={32}
                step={0.5}
                value={distance}
                onChange={e => emitCamera(sub, { distance: Number(e.target.value) })}
              />
            </label>
          )}
          {(sub === 'focus' ||
            sub === 'rail' ||
            sub === 'spline' ||
            sub === 'zoom' ||
            (sub === 'pan' && args.x === undefined && args.y === undefined) ||
            sub === 'orbit') && (
            <label className="cue-inspector__field">
              <span>Yaw ({yaw}°)</span>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={yaw}
                onChange={e => emitCamera(sub, { yaw: Number(e.target.value) })}
              />
            </label>
          )}
          {(sub === 'focus' ||
            sub === 'rail' ||
            sub === 'spline' ||
            sub === 'zoom' ||
            sub === 'orbit') && (
            <label className="cue-inspector__field">
              <span>Pitch ({pitch}°)</span>
              <input
                type="range"
                min={5}
                max={82}
                step={1}
                value={pitch}
                onChange={e => emitCamera(sub, { pitch: Number(e.target.value) })}
              />
            </label>
          )}
          {(sub === 'focus' || sub === 'roll') && (
            <label className="cue-inspector__field">
              <span>Roll ({roll}°)</span>
              <input
                type="range"
                min={-45}
                max={45}
                step={1}
                value={roll}
                onChange={e => emitCamera(sub, { roll: Number(e.target.value) })}
              />
            </label>
          )}
          {sub === 'shake' && (
            <label className="cue-inspector__field">
              <span>Intensity ({intensity})</span>
              <input
                type="range"
                min={1}
                max={20}
                step={0.5}
                value={intensity}
                onChange={e => emitCamera(sub, { intensity: Number(e.target.value) })}
              />
            </label>
          )}
          <label className="cue-inspector__field">
            <span>Duration ({duration}ms)</span>
            <input
              type="range"
              min={0}
              max={4000}
              step={50}
              value={duration}
              onChange={e => emitCamera(sub, { duration: Number(e.target.value) })}
            />
          </label>
        </div>
      </div>
    );
  }

  // =========================================================================
  // @transition Inspector
  // =========================================================================
  if (ast.type === 'transition') {
    const effect = String(ast.effect || 'fade').toLowerCase();
    const opts = ast.options || {};
    const direction =
      opts.direction || (effect.endsWith('_in') || effect.endsWith('-in') ? 'in' : 'out');
    const duration = numOr(opts.duration, 500);

    const emitTransition = (nextEff, nextDir, nextDur) => {
      onChangeCommand(
        `@transition ${nextEff} [direction=${nextDir},duration=${Math.max(100, Math.round(nextDur))}]`
      );
    };

    return (
      <div className="cue-inspector" aria-label="Transition cue inspector">
        <div className="cue-inspector__header">
          <span className="cue-inspector__title">
            <Sparkles size={12} aria-hidden="true" /> Transition Cue
          </span>
          {onPreviewTransition && (
            <button
              type="button"
              className="cue-inspector__action-btn"
              onClick={() => onPreviewTransition(effect, direction, duration)}
            >
              <Play size={11} aria-hidden="true" /> Preview
            </button>
          )}
        </div>

        <div className="cue-inspector__chips">
          {TRANSITION_EFFECTS.map(t => (
            <button
              key={t.id}
              type="button"
              className={`cue-inspector__chip${effect === t.id ? ' is-active' : ''}`}
              onClick={() => emitTransition(t.id, t.dir, duration)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="cue-inspector__grid">
          <div className="cue-inspector__field">
            <span>Direction</span>
            <div className="cue-inspector__chips">
              <button
                type="button"
                className={`cue-inspector__chip${direction === 'out' ? ' is-active' : ''}`}
                onClick={() => emitTransition(effect, 'out', duration)}
              >
                Out
              </button>
              <button
                type="button"
                className={`cue-inspector__chip${direction === 'in' ? ' is-active' : ''}`}
                onClick={() => emitTransition(effect, 'in', duration)}
              >
                In
              </button>
            </div>
          </div>
          <label className="cue-inspector__field">
            <span>Duration ({duration}ms)</span>
            <input
              type="range"
              min={100}
              max={3000}
              step={50}
              value={duration}
              onChange={e => emitTransition(effect, direction, Number(e.target.value))}
            />
          </label>
        </div>
      </div>
    );
  }

  // =========================================================================
  // @sprite Inspector
  // =========================================================================
  if (ast.type === 'sprite') {
    const actorId = ast.targetId || 'hero';
    const sub = String(ast.subcmd || 'walk').toLowerCase();
    const params = ast.params || [];
    const args = ast.args || {};
    const x = numOr(params[0], 8);
    const y = numOr(params[1], 8);
    const duration = numOr(args.duration, 550);
    const ease = args.ease || 'smoothstep';
    const facing = params[0] || 'S';
    const anim = params[0] || args.anim || 'idle';

    const emitSprite = (nextActor, nextSub, overrides = {}) => {
      const a = nextActor || actorId;
      const s = nextSub || sub;
      if (s === 'show' || s === 'hide') {
        onChangeCommand(`@sprite ${a} ${s}`);
        return;
      }
      if (s === 'face') {
        onChangeCommand(`@sprite ${a} face ${overrides.facing || facing}`);
        return;
      }
      if (s === 'animate' || s === 'anim') {
        onChangeCommand(`@sprite ${a} animate ${overrides.anim || anim}`);
        return;
      }
      const nx = numOr(overrides.x ?? x, 8);
      const ny = numOr(overrides.y ?? y, 8);
      if (s === 'teleport') {
        onChangeCommand(`@sprite ${a} teleport ${nx} ${ny}`);
        return;
      }
      const ndur = numOr(overrides.duration ?? duration, 550);
      const nease = overrides.ease || ease;
      onChangeCommand(`@sprite ${a} walk ${nx} ${ny} [duration=${ndur},ease=${nease}]`);
    };

    return (
      <div className="cue-inspector" aria-label="Sprite cue inspector">
        <div className="cue-inspector__header">
          <span className="cue-inspector__title">
            <User size={12} aria-hidden="true" /> Actor Cue · {actorId}
          </span>
        </div>

        <div className="cue-inspector__chips">
          {SPRITE_SUBCMDS.map(sc => (
            <button
              key={sc}
              type="button"
              className={`cue-inspector__chip${sub === sc ? ' is-active' : ''}`}
              onClick={() => emitSprite(actorId, sc)}
            >
              {sc}
            </button>
          ))}
        </div>

        {(sub === 'walk' || sub === 'move' || sub === 'teleport') && (
          <div className="cue-inspector__grid">
            <label className="cue-inspector__field">
              <span>X</span>
              <input
                type="number"
                step="0.5"
                value={x}
                onChange={e => emitSprite(actorId, sub, { x: Number(e.target.value) })}
              />
            </label>
            <label className="cue-inspector__field">
              <span>Y</span>
              <input
                type="number"
                step="0.5"
                value={y}
                onChange={e => emitSprite(actorId, sub, { y: Number(e.target.value) })}
              />
            </label>
            {sub !== 'teleport' && (
              <>
                <label className="cue-inspector__field">
                  <span>Duration ({duration}ms)</span>
                  <input
                    type="range"
                    min={100}
                    max={5000}
                    step={50}
                    value={duration}
                    onChange={e => emitSprite(actorId, sub, { duration: Number(e.target.value) })}
                  />
                </label>
                <label className="cue-inspector__field">
                  <span>Ease</span>
                  <select
                    value={ease}
                    onChange={e => emitSprite(actorId, sub, { ease: e.target.value })}
                  >
                    {EASE_LIST.map(el => (
                      <option key={el} value={el}>
                        {el}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
          </div>
        )}

        {sub === 'face' && (
          <div className="cue-inspector__chips">
            {FACING_DIRS.map(dir => (
              <button
                key={dir}
                type="button"
                className={`cue-inspector__chip${facing === dir ? ' is-active' : ''}`}
                onClick={() => emitSprite(actorId, 'face', { facing: dir })}
              >
                {dir}
              </button>
            ))}
          </div>
        )}

        {(sub === 'animate' || sub === 'anim') && (
          <div className="cue-inspector__chips">
            {SPRITE_ANIMS.map(a => (
              <button
                key={a}
                type="button"
                className={`cue-inspector__chip${anim === a ? ' is-active' : ''}`}
                onClick={() => emitSprite(actorId, 'animate', { anim: a })}
              >
                {a}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // @atmosphere Inspector
  // =========================================================================
  if (ast.type === 'atmosphere') {
    const preset = String(ast.preset || 'dusk').toLowerCase();
    const duration = numOr(ast.args?.duration, 600);
    return (
      <div className="cue-inspector" aria-label="Atmosphere cue inspector">
        <div className="cue-inspector__header">
          <span className="cue-inspector__title">
            <Sun size={12} aria-hidden="true" /> Atmosphere Cue
          </span>
        </div>
        <div className="cue-inspector__chips">
          {ATMOSPHERE_PRESETS.map(p => (
            <button
              key={p}
              type="button"
              className={`cue-inspector__chip${preset === p ? ' is-active' : ''}`}
              onClick={() => onChangeCommand(`@atmosphere ${p} [duration=${duration}]`)}
            >
              {p}
            </button>
          ))}
        </div>
        <label className="cue-inspector__field">
          <span>Duration ({duration}ms)</span>
          <input
            type="range"
            min={100}
            max={3000}
            step={100}
            value={duration}
            onChange={e =>
              onChangeCommand(`@atmosphere ${preset} [duration=${Number(e.target.value)}]`)
            }
          />
        </label>
      </div>
    );
  }

  // =========================================================================
  // @effect Inspector
  // =========================================================================
  if (ast.type === 'effect') {
    const sub = String(ast.subcmd || 'flash').toLowerCase();
    const duration = numOr(ast.args?.duration ?? ast.params?.[0], 220);
    return (
      <div className="cue-inspector" aria-label="Effect cue inspector">
        <div className="cue-inspector__header">
          <span className="cue-inspector__title">
            <Sparkles size={12} aria-hidden="true" /> Screen Effect Cue
          </span>
        </div>
        <div className="cue-inspector__chips">
          {EFFECT_PRESETS.map(fx => (
            <button
              key={fx}
              type="button"
              className={`cue-inspector__chip${sub === fx ? ' is-active' : ''}`}
              onClick={() =>
                onChangeCommand(
                  fx === 'clear' ? '@effect clear' : `@effect ${fx} [duration=${duration}]`
                )
              }
            >
              {fx}
            </button>
          ))}
        </div>
        {sub !== 'clear' && (
          <label className="cue-inspector__field">
            <span>Duration ({duration}ms)</span>
            <input
              type="range"
              min={50}
              max={2000}
              step={50}
              value={duration}
              onChange={e => onChangeCommand(`@effect ${sub} [duration=${Number(e.target.value)}]`)}
            />
          </label>
        )}
      </div>
    );
  }

  return null;
}
