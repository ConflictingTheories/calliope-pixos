import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { Play, Pause, RotateCcw, ExternalLink } from 'lucide-react';
import {
  listPixelVfx,
  listTransitions,
  listPixelVfxCategories,
  getPixelVfxInfo,
} from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import {
  DEFAULT_TRACKS,
  VFX_PRESETS,
  TIMELINE_LANES,
  compileTracksToPxc,
  parsePxcToTracks,
  parseBracketArgs,
  formatBracketArgs,
  renderVfxPreviewFrame,
} from './vfxTimelineUtils.js';

export { compileTracksToPxc, parsePxcToTracks };
import {
  BUILTIN_VFX_DEFINITIONS,
  buildVfxArgs,
} from 'pixospritz-core/engine/core/vfx/builtinVfxDefinitions.js';
import { Button } from '@pixospritz/ui';
import { keymap } from '../../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useToast } from '../../shared/components/Toast.jsx';
import './VFXSkillEditor.css';

const EMPTY_FILES = [];

/**
 * @param {{ step: Record<string, any>, onChangeArgs: Function, spriteIds?: Array<any>, audioFiles?: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function TypedArgsEditor({
  step,
  onChangeArgs,
  spriteIds = EMPTY_FILES,
  audioFiles = EMPTY_FILES,
  scriptFiles = EMPTY_FILES,
  onOpenAsset = null,
}) {
  const parsed = parseBracketArgs(step.args);

  if (step.command === '@camera') {
    const camMode = parsed.positional[0] || 'zoom';
    const emitCam = (mode, params) => onChangeArgs(formatBracketArgs([mode], params));
    return (
      <div className="ps-row-wrap-grow">
        <select
          aria-label="Camera mode"
          value={camMode}
          onChange={e => {
            const next = e.target.value;
            if (next === 'shake') {
              emitCam(next, { intensity: parsed.intensity ?? 6, duration: parsed.duration ?? 260 });
            } else if (next === 'pan' || next === 'focus') {
              emitCam(next, {
                x: parsed.x ?? 5,
                y: parsed.y ?? 5,
                duration: parsed.duration ?? 350,
              });
            } else if (next === 'pop' || next === 'reset') {
              emitCam(next, { duration: parsed.duration ?? 300 });
            } else {
              emitCam(next, {
                distance: parsed.distance ?? 12,
                pitch: parsed.pitch ?? 24,
                duration: parsed.duration ?? 350,
              });
            }
          }}
          className="vfx-input vfx-input--72"
        >
          {['zoom', 'shake', 'pan', 'focus', 'pop', 'reset'].map(m => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        {camMode === 'shake' && (
          <label className="ps-text-xxs">
            Int{' '}
            <input
              type="number"
              step="0.5"
              aria-label="Shake intensity"
              value={Number(parsed.intensity ?? 6)}
              onChange={e =>
                emitCam(camMode, {
                  intensity: e.target.value,
                  duration: parsed.duration ?? 260,
                })
              }
              className="vfx-input"
            />
          </label>
        )}
        {(camMode === 'pan' || camMode === 'focus') && (
          <>
            <label className="ps-text-xxs">
              X{' '}
              <input
                type="number"
                aria-label="Camera X"
                value={Number(parsed.x ?? 5)}
                onChange={e =>
                  emitCam(camMode, {
                    x: e.target.value,
                    y: parsed.y ?? 5,
                    duration: parsed.duration ?? 350,
                  })
                }
                className="vfx-input vfx-input--44"
              />
            </label>
            <label className="ps-text-xxs">
              Y{' '}
              <input
                type="number"
                aria-label="Camera Y"
                value={Number(parsed.y ?? 5)}
                onChange={e =>
                  emitCam(camMode, {
                    x: parsed.x ?? 5,
                    y: e.target.value,
                    duration: parsed.duration ?? 350,
                  })
                }
                className="vfx-input vfx-input--44"
              />
            </label>
          </>
        )}
        {camMode === 'zoom' && (
          <>
            <label className="ps-text-xxs">
              Dist{' '}
              <input
                type="number"
                aria-label="Camera distance"
                value={Number(parsed.distance ?? 12)}
                onChange={e =>
                  emitCam(camMode, {
                    distance: e.target.value,
                    pitch: parsed.pitch ?? 24,
                    duration: parsed.duration ?? 350,
                  })
                }
                className="vfx-input"
              />
            </label>
            <label className="ps-text-xxs">
              Pitch{' '}
              <input
                type="number"
                aria-label="Camera pitch"
                value={Number(parsed.pitch ?? 24)}
                onChange={e =>
                  emitCam(camMode, {
                    distance: parsed.distance ?? 12,
                    pitch: e.target.value,
                    duration: parsed.duration ?? 350,
                  })
                }
                className="vfx-input"
              />
            </label>
          </>
        )}
        <label className="ps-text-xxs">
          Dur(ms){' '}
          <input
            type="number"
            aria-label="Camera duration"
            value={Number(parsed.duration ?? 350)}
            onChange={e => {
              const params = { duration: e.target.value };
              if (camMode === 'shake') params.intensity = parsed.intensity ?? 6;
              else if (camMode === 'pan' || camMode === 'focus') {
                params.x = parsed.x ?? 5;
                params.y = parsed.y ?? 5;
              } else if (camMode === 'zoom') {
                params.distance = parsed.distance ?? 12;
                params.pitch = parsed.pitch ?? 24;
              }
              emitCam(camMode, params);
            }}
            className="vfx-input"
          />
        </label>
      </div>
    );
  }

  if (step.command === '@vfx') {
    const kind = parsed.positional[0] || 'fire';
    const categories = listPixelVfxCategories();
    const emit = patch => {
      const base = {
        x: parsed.x ?? 5,
        y: parsed.y ?? 5,
        z: parsed.z ?? 1,
        count: parsed.count ?? 48,
      };
      const extra = {};
      for (const key of ['scale', 'intensity', 'duration', 'palette', 'seed']) {
        if (parsed[key] !== undefined) extra[key] = parsed[key];
      }
      if (parsed.loop !== undefined) extra.loop = parsed.loop;
      onChangeArgs(formatBracketArgs([patch.kind ?? kind], { ...base, ...extra, ...patch }));
    };
    const palette = String(parsed.palette || '')
      .split(',')
      .map(c => c.trim())
      .filter(Boolean);
    const info = getPixelVfxInfo(kind);
    return (
      <div className="ps-row-wrap-grow">
        <select
          aria-label="VFX effect"
          value={kind}
          onChange={e => emit({ kind: e.target.value })}
          className="vfx-input vfx-input--108"
        >
          {categories.map(cat => (
            <optgroup key={cat} label={cat}>
              {listPixelVfx()
                .filter(fx => fx.category === cat)
                .map(fx => (
                  <option key={fx.id} value={fx.id}>
                    {fx.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <label className="ps-text-xxs">
          X{' '}
          <input
            type="number"
            aria-label="VFX X"
            value={Number(parsed.x ?? 5)}
            onChange={e => emit({ x: e.target.value })}
            className="vfx-input vfx-input--42"
          />
        </label>
        <label className="ps-text-xxs">
          Y{' '}
          <input
            type="number"
            aria-label="VFX Y"
            value={Number(parsed.y ?? 5)}
            onChange={e => emit({ y: e.target.value })}
            className="vfx-input vfx-input--42"
          />
        </label>
        <label className="ps-text-xxs">
          Z{' '}
          <input
            type="number"
            step="0.5"
            aria-label="VFX Z"
            value={Number(parsed.z ?? 1)}
            onChange={e => emit({ z: e.target.value })}
            className="vfx-input vfx-input--42"
          />
        </label>
        <label className="ps-text-xxs">
          Count{' '}
          <input
            type="number"
            aria-label="VFX particle count"
            value={Number(parsed.count ?? 48)}
            onChange={e => emit({ count: e.target.value })}
            className="vfx-input"
          />
        </label>
        <label className="ps-text-xxs" title="Scale multiplier">
          Scale{' '}
          <input
            type="number"
            step="0.05"
            aria-label="VFX scale"
            value={parsed.scale !== undefined ? Number(parsed.scale) : ''}
            placeholder="1"
            onChange={e => emit({ scale: e.target.value === '' ? undefined : e.target.value })}
            className="vfx-input vfx-input--52"
          />
        </label>
        <label className="ps-text-xxs" title="Intensity multiplier">
          Int{' '}
          <input
            type="number"
            step="0.05"
            aria-label="VFX intensity"
            value={parsed.intensity !== undefined ? Number(parsed.intensity) : ''}
            placeholder="1"
            onChange={e => emit({ intensity: e.target.value === '' ? undefined : e.target.value })}
            className="vfx-input vfx-input--48"
          />
        </label>
        <label className="ps-text-xxs" title="Duration in seconds">
          Dur(s){' '}
          <input
            type="number"
            step="0.1"
            aria-label="VFX duration"
            value={parsed.duration !== undefined ? Number(parsed.duration) : ''}
            placeholder="auto"
            onChange={e => emit({ duration: e.target.value === '' ? undefined : e.target.value })}
            className="vfx-input vfx-input--48"
          />
        </label>
        <label className="ps-text-xxs" title="Deterministic RNG seed">
          Seed{' '}
          <input
            type="number"
            aria-label="VFX seed"
            value={parsed.seed !== undefined ? Number(parsed.seed) : ''}
            placeholder="rnd"
            onChange={e => emit({ seed: e.target.value === '' ? undefined : e.target.value })}
            className="vfx-input vfx-input--48"
          />
        </label>
        <label className="vfx-skill-editor__check" title="Loop effect">
          <input
            type="checkbox"
            aria-label="VFX loop"
            checked={parsed.loop === 'true' || parsed.loop === true}
            onChange={e => emit({ loop: e.target.checked ? 'true' : undefined })}
          />
          Loop
        </label>
        <label className="ps-text-xxs" title="Palette colors, comma separated hex">
          Palette
          <input
            type="text"
            aria-label="VFX palette"
            value={parsed.palette || ''}
            placeholder="#fff,#f43f5e"
            onChange={e => emit({ palette: e.target.value || undefined })}
            className="vfx-input vfx-input--120"
          />
        </label>
        {palette.map((hex, i) => (
          <span
            key={`${hex}-${i}`}
            title={hex}
            className="vfx-skill-editor__swatch"
            style={{ background: hex }}
          />
        ))}
        <input
          type="color"
          aria-label="VFX primary color"
          value={palette[1] || palette[0] || '#ffffff'}
          onChange={e => {
            const next = palette.length > 0 ? [...palette] : ['#ffffff'];
            if (next.length > 1) next[1] = e.target.value;
            else next[0] = e.target.value;
            emit({ palette: next.join(',') });
          }}
          className="vfx-skill-editor__color-picker"
        />
        {info?.description && (
          <span title={info.description} className="vfx-skill-editor__desc">
            {info.description}
          </span>
        )}
      </div>
    );
  }

  if (step.command === '@hitstop') {
    return (
      <label className="vfx-skill-editor__flex-label">
        Duration (ms){' '}
        <input
          type="number"
          aria-label="Hitstop duration"
          value={Number(parsed.positional[0] ?? 120)}
          onChange={e => onChangeArgs(String(e.target.value))}
          className="vfx-input"
        />
      </label>
    );
  }

  if (step.command === '@damage') {
    return (
      <div className="vfx-skill-editor__inline-group">
        <label className="ps-text-xxs">
          Amount{' '}
          <input
            type="text"
            aria-label="Damage amount"
            value={parsed.positional[0] || '9999'}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([e.target.value], {
                  x: parsed.x ?? 5,
                  y: parsed.y ?? 5,
                  kind: parsed.kind || '',
                })
              )
            }
            className="vfx-input vfx-input--64"
          />
        </label>
        <select
          aria-label="Damage kind"
          value={parsed.kind || ''}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([parsed.positional[0] || '9999'], {
                x: parsed.x ?? 5,
                y: parsed.y ?? 5,
                kind: e.target.value,
              })
            )
          }
          className="vfx-input vfx-input--72"
        >
          <option value="">normal</option>
          <option value="crit">crit</option>
          <option value="heal">heal</option>
        </select>
      </div>
    );
  }

  if (step.command === '@sprite') {
    const spriteName = parsed.positional[0] || 'hero';
    const matchingSpritePath = `sprites/${spriteName}.json`;
    const hasSpriteAsset = spriteIds.includes(spriteName);
    return (
      <div className="ps-row-wrap-grow">
        <input
          type="text"
          list="vfx-sprite-ids"
          aria-label="Sprite ID"
          placeholder="sprite"
          value={spriteName}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([e.target.value, parsed.positional[1] || 'anim'], {
                name: parsed.name ?? 'skill',
              })
            )
          }
          className="vfx-input vfx-input--88"
        />
        <input
          type="text"
          aria-label="Animation name"
          placeholder="anim"
          value={parsed.name ?? 'skill'}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([parsed.positional[0] || 'hero', parsed.positional[1] || 'anim'], {
                name: e.target.value,
              })
            )
          }
          className="vfx-input vfx-input--72"
        />
        {onOpenAsset && hasSpriteAsset && (
          <Button
            size="small"
            variant="ghost"
            onClick={() => onOpenAsset(matchingSpritePath)}
            title={`Open ${matchingSpritePath}`}
          >
            <ExternalLink size={11} /> Sprite
          </Button>
        )}
      </div>
    );
  }

  if (step.command === '@audio') {
    const sub = parsed.positional[0] || 'sfx';
    const target = parsed.positional[1] || '';
    return (
      <div className="ps-row-wrap-grow">
        <select
          aria-label="Audio mode"
          value={sub}
          onChange={e => onChangeArgs(formatBracketArgs([e.target.value, target]))}
          className="vfx-input vfx-input--68"
        >
          <option value="sfx">sfx</option>
          <option value="play">bgm</option>
          <option value="stop">stop</option>
        </select>
        <input
          type="text"
          list="vfx-audio-files"
          aria-label="Audio file"
          placeholder="audio/sfx/impact.ogg"
          value={target}
          onChange={e => onChangeArgs(formatBracketArgs([sub, e.target.value]))}
          className="vfx-input vfx-input--flex"
        />
      </div>
    );
  }

  if (step.command === '@transition') {
    const kind = parsed.positional[0] || 'bayer_fade';
    return (
      <div className="ps-row-wrap-grow">
        <select
          aria-label="Transition style"
          value={kind}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([e.target.value], {
                duration: parsed.duration ?? 600,
                color: parsed.color ?? '#090d1a',
                direction: parsed.direction ?? 'out',
              })
            )
          }
          className="vfx-input vfx-input--118"
        >
          {listTransitions().map(tr => (
            <option key={tr.id} value={tr.id}>
              {tr.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Transition direction"
          value={parsed.direction || 'out'}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([kind], {
                duration: parsed.duration ?? 600,
                color: parsed.color ?? '#090d1a',
                direction: e.target.value,
              })
            )
          }
          className="vfx-input"
        >
          <option value="out">out</option>
          <option value="in">in</option>
        </select>
        <label className="ps-text-xxs">
          Dur(ms){' '}
          <input
            type="number"
            aria-label="Transition duration"
            value={Number(parsed.duration ?? 600)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([kind], {
                  duration: e.target.value,
                  color: parsed.color ?? '#090d1a',
                  direction: parsed.direction ?? 'out',
                })
              )
            }
            className="vfx-input"
          />
        </label>
      </div>
    );
  }

  if (step.command === '@effect') {
    const eff = parsed.positional[0] || 'flash';
    const EFFECT_OPTIONS = [
      'flash',
      'bloom',
      'vignette',
      'chromaticAberration',
      'focalShift',
      'radialBlur',
      'colorGrade',
      'crt',
      'scanlines',
      'pixelate',
      'posterize',
      'grayscale',
      'sepia',
      'thermal',
      'filmGrain',
      'clear',
    ];
    return (
      <div className="ps-row-wrap-grow">
        <select
          aria-label="Screen effect"
          value={EFFECT_OPTIONS.includes(eff) ? eff : 'flash'}
          onChange={e =>
            onChangeArgs(formatBracketArgs([e.target.value, parsed.positional[1] || '180']))
          }
          className="vfx-input vfx-input--124"
        >
          {EFFECT_OPTIONS.map(k => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <label className="ps-text-xxs">
          Dur(ms){' '}
          <input
            type="number"
            aria-label="Effect duration"
            value={Number(parsed.positional[1] ?? 180)}
            onChange={e => onChangeArgs(formatBracketArgs([eff, e.target.value]))}
            className="vfx-input"
          />
        </label>
      </div>
    );
  }

  if (step.command === '@timescale') {
    const scaleVal = Number(parsed.positional[0] ?? parsed.scale ?? 0.35);
    const durVal = Number(parsed.duration ?? 400);
    return (
      <div className="ps-row-wrap-grow">
        <label className="ps-text-xxs">
          Scale{' '}
          <input
            type="number"
            step="0.05"
            min="0.05"
            max="4"
            aria-label="Time scale"
            value={scaleVal}
            onChange={e => onChangeArgs(formatBracketArgs([e.target.value], { duration: durVal }))}
            className="vfx-input"
          />
        </label>
        <label className="ps-text-xxs">
          Dur(ms){' '}
          <input
            type="number"
            aria-label="Time scale duration"
            value={durVal}
            onChange={e =>
              onChangeArgs(formatBracketArgs([String(scaleVal)], { duration: e.target.value }))
            }
            className="vfx-input"
          />
        </label>
      </div>
    );
  }

  if (step.command === '@atmosphere') {
    const preset = parsed.positional[0] || parsed.preset || 'dusk';
    const durVal = Number(parsed.duration ?? 600);
    return (
      <div className="ps-row-wrap-grow">
        <select
          aria-label="Atmosphere preset"
          value={preset}
          onChange={e => onChangeArgs(formatBracketArgs([e.target.value], { duration: durVal }))}
          className="vfx-input vfx-input--96"
        >
          {['day', 'dawn', 'dusk', 'night', 'storm', 'cavern', 'sanctum', 'void'].map(p => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <label className="ps-text-xxs">
          Dur(ms){' '}
          <input
            type="number"
            aria-label="Atmosphere duration"
            value={durVal}
            onChange={e => onChangeArgs(formatBracketArgs([preset], { duration: e.target.value }))}
            className="vfx-input"
          />
        </label>
      </div>
    );
  }

  if (step.command === '@bloom') {
    return (
      <div className="ps-row-wrap-grow">
        <label className="ps-text-xxs">
          Int{' '}
          <input
            type="number"
            step="0.1"
            aria-label="Bloom intensity"
            value={Number(parsed.intensity ?? 0.8)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([], {
                  intensity: e.target.value,
                  threshold: parsed.threshold ?? 0.6,
                })
              )
            }
            className="vfx-input"
          />
        </label>
        <label className="ps-text-xxs">
          Thresh{' '}
          <input
            type="number"
            step="0.05"
            aria-label="Bloom threshold"
            value={Number(parsed.threshold ?? 0.6)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([], {
                  intensity: parsed.intensity ?? 0.8,
                  threshold: e.target.value,
                })
              )
            }
            className="vfx-input"
          />
        </label>
      </div>
    );
  }

  if (step.command === '@focal') {
    return (
      <div className="ps-row-wrap-grow">
        <label className="ps-text-xxs">
          Dist{' '}
          <input
            type="number"
            aria-label="Focal distance"
            value={Number(parsed.distance ?? 12)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([], { distance: e.target.value, blur: parsed.blur ?? 2.5 })
              )
            }
            className="vfx-input"
          />
        </label>
        <label className="ps-text-xxs">
          Blur{' '}
          <input
            type="number"
            step="0.25"
            aria-label="Focal blur"
            value={Number(parsed.blur ?? 2.5)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([], { distance: parsed.distance ?? 12, blur: e.target.value })
              )
            }
            className="vfx-input"
          />
        </label>
      </div>
    );
  }

  if (step.command === '@light') {
    return (
      <div className="ps-row-wrap-grow">
        <label className="ps-text-xxs">
          Color{' '}
          <input
            type="color"
            aria-label="Light color"
            value={parsed.color || '#fbbf24'}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([], {
                  color: e.target.value,
                  intensity: parsed.intensity ?? 1.2,
                })
              )
            }
            className="vfx-skill-editor__color-picker"
          />
        </label>
        <label className="ps-text-xxs">
          Int{' '}
          <input
            type="number"
            step="0.1"
            aria-label="Light intensity"
            value={Number(parsed.intensity ?? 1.2)}
            onChange={e =>
              onChangeArgs(
                formatBracketArgs([], {
                  color: parsed.color || '#fbbf24',
                  intensity: e.target.value,
                })
              )
            }
            className="vfx-input"
          />
        </label>
      </div>
    );
  }

  if (step.command === '@skybox') {
    const sky = parsed.positional[0] || parsed.preset || 'twilight';
    return (
      <input
        type="text"
        aria-label="Skybox preset"
        value={sky}
        onChange={e => onChangeArgs(formatBracketArgs([e.target.value]))}
        className="vfx-input vfx-input--120"
      />
    );
  }

  if (step.command === '@script') {
    const scriptPath = parsed.positional[0] || '';
    const hookName = parsed.hook ?? parsed.positional[1] ?? '';
    const hasScriptAsset = scriptFiles.includes(scriptPath);
    return (
      <div className="ps-row-wrap-grow">
        <input
          type="text"
          list="vfx-script-files"
          aria-label="Script file"
          placeholder="scripts/skill.pxs"
          value={scriptPath}
          onChange={e =>
            onChangeArgs(formatBracketArgs([e.target.value], hookName ? { hook: hookName } : {}))
          }
          className="vfx-input vfx-input--flex-wide"
        />
        <input
          type="text"
          aria-label="Script hook"
          placeholder="hook (optional)"
          value={hookName}
          onChange={e =>
            onChangeArgs(
              formatBracketArgs([scriptPath], e.target.value ? { hook: e.target.value } : {})
            )
          }
          className="vfx-input vfx-input--92"
        />
        {onOpenAsset && hasScriptAsset && (
          <Button
            size="small"
            variant="ghost"
            onClick={() => onOpenAsset(scriptPath)}
            title={`Open ${scriptPath}`}
          >
            <ExternalLink size={11} /> Script
          </Button>
        )}
      </div>
    );
  }

  return (
    <input
      type="text"
      value={step.args}
      onChange={e => onChangeArgs(e.target.value)}
      className="vfx-input vfx-input--raw"
    />
  );
}

TypedArgsEditor.propTypes = {
  step: PropTypes.object.isRequired,
  onChangeArgs: PropTypes.func.isRequired,
  spriteIds: PropTypes.arrayOf(PropTypes.string),
  audioFiles: PropTypes.arrayOf(PropTypes.string),
  scriptFiles: PropTypes.arrayOf(PropTypes.string),
  onOpenAsset: PropTypes.func,
};

/**
 * @param {{ documentPath?: string, initialSkillName?: string, initialTracks?: Array<any>, initialPxcContent?: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function VFXSkillEditor({
  documentPath = null,
  initialSkillName = 'Crimson Flame',
  initialTracks = null,
  initialPxcContent = '',
  initialMetadata = null,
  packageFiles = EMPTY_FILES,
  usedBy = EMPTY_FILES,
  onSave,
  onExportPxc,
  onOpenAsset = null,
  onSelectVfxFile = null,
  onRegisterUndoHandler = null,
}) {
  const toast = useToast();
  const parsedPxc = useMemo(
    () => (initialPxcContent ? parsePxcToTracks(initialPxcContent) : null),
    [initialPxcContent]
  );
  const initialTracksResolved = useMemo(() => {
    if (Array.isArray(initialTracks) && initialTracks.length > 0) return initialTracks;
    if (Array.isArray(initialMetadata?.tracks) && initialMetadata.tracks.length > 0) {
      return initialMetadata.tracks;
    }
    if (parsedPxc?.tracks?.length > 0) return parsedPxc.tracks;
    return DEFAULT_TRACKS;
  }, [initialTracks, initialMetadata, parsedPxc]);

  const initialResolvedName = initialMetadata?.name || parsedPxc?.skillName || initialSkillName;
  const [selectedTrackId, setSelectedTrackId] = useState(null);
  const vfxHistory = useUndoHistory(
    {
      skillName: initialResolvedName,
      tracks: initialTracksResolved,
    },
    { maxHistory: 40, debounceMs: 300 }
  );
  const {
    reset: resetVfxHistory,
    commit: commitVfxHistory,
    undo: undoVfxHistory,
    redo: redoVfxHistory,
  } = vfxHistory;
  const skillName = vfxHistory.current.skillName;
  const tracks = vfxHistory.current.tracks;
  const history = vfxHistory.entries;
  const historyIndex = vfxHistory.index;
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [rawMode, setRawMode] = useState(false);
  const [showDsl, setShowDsl] = useState(true);
  const [showLibrary, setShowLibrary] = useState(false);
  const [libraryCategory, setLibraryCategory] = useState('all');
  const [playheadMs, setPlayheadMs] = useState(500);
  const [isPlaying, setIsPlaying] = useState(false);
  const [previewCaster, setPreviewCaster] = useState('hero');
  const [casterCoord, setCasterCoord] = useState({ x: 2, y: 5 });
  const [targetCoord, setTargetCoord] = useState({ x: 5, y: 5 });
  const canvasRef = useRef(null);
  const rootRef = useRef(null);
  const lastFrameRef = useRef(null);

  // Re-sync editor state when switching VFX files or receiving updated props
  useEffect(() => {
    const nextName = initialMetadata?.name || parsedPxc?.skillName || initialSkillName;
    resetVfxHistory({
      skillName: nextName,
      tracks: JSON.parse(JSON.stringify(initialTracksResolved)),
    });
    setSelectedTrackId(null);
    setDirty(false);
  }, [
    documentPath,
    initialSkillName,
    initialTracksResolved,
    initialMetadata?.name,
    parsedPxc?.skillName,
    resetVfxHistory,
  ]);

  const buildSavePayload = useCallback(() => {
    const baseMeta = initialMetadata && typeof initialMetadata === 'object' ? initialMetadata : {};
    const maxMs = Math.max(600, ...tracks.map(t => (Number(t.timeMs) || 0) + 450));
    return {
      ...baseMeta,
      id: baseMeta.id || skillName || 'vfx',
      name: skillName,
      durationMs: maxMs,
      tracks,
    };
  }, [initialMetadata, skillName, tracks]);

  const commitState = useCallback(
    (nextName, nextTracks, { debounced = false } = {}) => {
      commitVfxHistory(
        {
          skillName: nextName,
          tracks: JSON.parse(JSON.stringify(nextTracks)),
        },
        { debounced }
      );
      setSaveError('');
      setDirty(true);
    },
    [commitVfxHistory]
  );

  const undo = useCallback(() => {
    if (!vfxHistory.canUndo) return;
    undoVfxHistory();
    setDirty(true);
  }, [vfxHistory.canUndo, undoVfxHistory]);

  const redo = useCallback(() => {
    if (!vfxHistory.canRedo) return;
    redoVfxHistory();
    setDirty(true);
  }, [vfxHistory.canRedo, redoVfxHistory]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  const undoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyIndex) }, (_, i) => ({
        id: `vfx_u_${historyIndex - i}`,
        label: `VFX timeline edit #${historyIndex - i}`,
      })),
    [historyIndex]
  );
  const redoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, history.length - 1 - historyIndex) }, (_, i) => ({
        id: `vfx_r_${historyIndex + 1 + i}`,
        label: `VFX timeline edit #${historyIndex + 1 + i}`,
      })),
    [history.length, historyIndex]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: 'VFX & Skill Editor',
    canUndo: vfxHistory.canUndo,
    canRedo: vfxHistory.canRedo,
    undoLabel: vfxHistory.canUndo ? 'VFX timeline edit' : null,
    redoLabel: vfxHistory.canRedo ? 'VFX timeline edit' : null,
    undoEntries,
    redoEntries,
    undo,
    redo,
  });

  useEffect(() => {
    if (typeof onRegisterUndoHandler === 'function') return undefined;
    const isActive = () => Boolean(rootRef.current?.offsetParent);
    const offs = [
      keymap.register('vfx.undo', 'ctrl+z', () => undoRef.current?.(), { when: isActive }),
      keymap.register('vfx.redo', 'ctrl+shift+z', () => redoRef.current?.(), { when: isActive }),
      keymap.register('vfx.redo-alt', 'ctrl+y', () => redoRef.current?.(), { when: isActive }),
    ];
    return () => offs.forEach(off => off());
  }, [onRegisterUndoHandler]);

  useEffect(() => {
    if (!documentPath) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: documentPath, dirty } })
    );
  }, [documentPath, dirty]);

  useShellSave(documentPath, async () => {
    if (!dirty || !onSave) return;
    try {
      await onSave(buildSavePayload());
      setSaveError('');
      setDirty(false);
      toast.success(documentPath ? `Saved ${documentPath}` : 'Saved VFX timeline');
    } catch (err) {
      setSaveError(err?.message || 'Failed to save VFX file.');
    }
  });

  const vfxFiles = useMemo(
    () => (packageFiles || []).filter(p => p.endsWith('.vfx.json')).sort(),
    [packageFiles]
  );
  const spriteIds = useMemo(
    () =>
      (packageFiles || [])
        .filter(p => /^sprites\/[^/]+\.json$/i.test(p))
        .map(p => p.replace(/^sprites\//, '').replace(/\.json$/i, ''))
        .sort(),
    [packageFiles]
  );
  const audioFiles = useMemo(
    () => (packageFiles || []).filter(p => /\.(ogg|wav|mp3)$/i.test(p)).sort(),
    [packageFiles]
  );
  const scriptFiles = useMemo(
    () => (packageFiles || []).filter(p => p.endsWith('.pxs')).sort(),
    [packageFiles]
  );
  const characterIds = useMemo(
    () =>
      (packageFiles || [])
        .filter(p => /^characters\/[^/]+\.json$/i.test(p))
        .map(p => p.replace(/^characters\//, '').replace(/\.json$/i, ''))
        .sort(),
    [packageFiles]
  );
  const companionPxc = useMemo(() => {
    const slug =
      String(skillName || '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'skill';
    const byDoc = documentPath?.endsWith('.vfx.json')
      ? documentPath.replace(/\.vfx\.json$/i, '.pxc')
      : null;
    const candidates = [byDoc, `vfx/${slug}.pxc`, `cutscenes/${slug}.pxc`].filter(Boolean);
    return candidates.find(c => (packageFiles || []).includes(c)) || null;
  }, [documentPath, skillName, packageFiles]);
  const hasSkillsDb = (packageFiles || []).includes('data/skills.json');
  const hasItemsDb = (packageFiles || []).includes('data/items.json');

  const pxcSource = useMemo(() => compileTracksToPxc(skillName, tracks), [skillName, tracks]);
  const maxTimeMs = useMemo(
    () => Math.max(1000, ...tracks.map(t => (t.timeMs || 0) + 450)),
    [tracks]
  );

  useEffect(() => {
    if (!isPlaying) {
      lastFrameRef.current = null;
      return undefined;
    }
    let rafId = null;
    const tick = now => {
      if (lastFrameRef.current == null) lastFrameRef.current = now;
      const dt = now - lastFrameRef.current;
      lastFrameRef.current = now;
      setPlayheadMs(prev => {
        const next = prev + dt;
        if (next >= maxTimeMs) return 0;
        return Math.round(next);
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, maxTimeMs]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderVfxPreviewFrame(ctx, canvas.width, canvas.height, tracks, playheadMs, {
      casterCoord,
      targetCoord,
      casterLabel: previewCaster || 'hero',
    });
  }, [tracks, playheadMs, casterCoord, targetCoord, previewCaster]);

  const addKeyframe = useCallback(
    command => {
      const DEFAULT_ARGS_BY_CMD = {
        '@hitstop': '120',
        '@timescale': '0.35 [duration=400]',
        '@vfx': 'sparks [x=5] [y=5] [z=1] [count=36]',
        '@camera': 'zoom [distance=12] [pitch=24] [duration=350]',
        '@damage': '999 [x=5] [y=5]',
        '@transition': 'bayer_fade [duration=600] [color=#090d1a] [direction=out]',
        '@audio': `sfx ${audioFiles[0] || 'audio/sfx/impact.ogg'}`,
        '@effect': 'flash 180',
        '@atmosphere': 'dusk [duration=600]',
        '@bloom': '[intensity=0.8] [threshold=0.6]',
        '@focal': '[distance=12] [blur=2.5]',
        '@light': '[color=#fbbf24] [intensity=1.2]',
        '@skybox': 'twilight',
        '@script': `${scriptFiles[0] || 'scripts/skill.pxs'}`,
        '@sprite': 'hero anim [name=skill]',
      };
      const nextTracks = [
        ...tracks,
        {
          id: `t_${Date.now()}_${tracks.length}`,
          timeMs: playheadMs,
          command,
          args: DEFAULT_ARGS_BY_CMD[command] ?? 'hero anim [name=skill]',
        },
      ];
      commitState(skillName, nextTracks);
    },
    [playheadMs, tracks, skillName, commitState, audioFiles, scriptFiles]
  );

  // Insert a library effect (built-in definition or raw effect id) as an @vfx keyframe.
  const insertLibraryEffect = useCallback(
    (effectId, def = null) => {
      const args = def
        ? buildVfxArgs(def.id, { ...(def.overrides || {}), x: 5, y: 5, z: 1 })
        : buildVfxArgs(effectId, { x: 5, y: 5, z: 1, count: 48 });
      const nextTracks = [
        ...tracks,
        { id: `lib_${Date.now()}_${tracks.length}`, timeMs: playheadMs, command: '@vfx', args },
      ];
      commitState(skillName, nextTracks);
    },
    [playheadMs, tracks, skillName, commitState]
  );

  // Clone the selected @vfx keyframe into a new timeline track with a tinted palette.
  const cloneSelectedVfx = useCallback(() => {
    const step =
      tracks.find(t => t.id === selectedTrackId) || tracks.find(t => t.command === '@vfx');
    if (!step) return;
    const parsed = parseBracketArgs(step.args);
    const kind = parsed.positional[0] || 'fire';
    const copy = {
      id: `clone_${Date.now()}`,
      timeMs: (step.timeMs || 0) + 120,
      command: '@vfx',
      args: buildVfxArgs(kind, {
        ...parsed,
        x: parsed.x ?? 5,
        y: parsed.y ?? 5,
        z: parsed.z ?? 1,
        seed: (Number(parsed.seed) || 0) + 17,
      }),
    };
    commitState(skillName, [...tracks, copy]);
    setSelectedTrackId(copy.id);
  }, [tracks, selectedTrackId, skillName, commitState]);

  const libraryEffects = useMemo(() => {
    const defs = BUILTIN_VFX_DEFINITIONS;
    const filtered =
      libraryCategory === 'all' ? defs : defs.filter(d => d.category === libraryCategory);
    return filtered;
  }, [libraryCategory]);

  const libraryCategories = useMemo(
    () => ['all', ...Array.from(new Set(BUILTIN_VFX_DEFINITIONS.map(d => d.category)))],
    []
  );

  return (
    <div ref={rootRef} className="vfx-skill-editor">
      <div className="vfx-skill-editor__topbar">
        <div className="vfx-skill-editor__identity">
          <span className="vfx-skill-editor__title">VFX &amp; Skill Timeline</span>
          {vfxFiles.length > 0 && (
            <select
              aria-label="Switch VFX file"
              value={vfxFiles.includes(documentPath) ? documentPath : ''}
              onChange={e => {
                const next = e.target.value;
                if (next) (onSelectVfxFile || onOpenAsset)?.(next);
              }}
              className="ps-input vfx-input--id-155"
            >
              <option value="">VFX Files ({vfxFiles.length})</option>
              {vfxFiles.map(vf => (
                <option key={vf} value={vf}>
                  {vf.replace(/^vfx\//, '')}
                </option>
              ))}
            </select>
          )}
          <input
            type="text"
            aria-label="Skill name"
            value={skillName}
            onChange={e => commitState(e.target.value, tracks, { debounced: true })}
            className="ps-input vfx-input--id-180"
          />
          <select
            aria-label="Load VFX preset"
            value=""
            onChange={e => {
              const presetName = e.target.value;
              const preset = VFX_PRESETS[presetName];
              if (preset) {
                commitState(
                  presetName,
                  preset.map((step, i) => ({ ...step, id: `p_${Date.now()}_${i}` }))
                );
                setPlayheadMs(0);
                setIsPlaying(true);
              }
            }}
            className="ps-input vfx-input--id-148"
          >
            <option value="">Load preset…</option>
            {Object.keys(VFX_PRESETS).map(name => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="vfx-skill-editor__actions">
          <Button size="small" variant="secondary" disabled={!vfxHistory.canUndo} onClick={undo}>
            Undo
          </Button>
          <Button size="small" variant="secondary" disabled={!vfxHistory.canRedo} onClick={redo}>
            Redo
          </Button>
          {onSave && (
            <Button
              size="small"
              variant="primary"
              onClick={async () => {
                try {
                  await onSave(buildSavePayload());
                  setSaveError('');
                  setDirty(false);
                  toast.success(documentPath ? `Saved ${documentPath}` : 'Saved VFX timeline');
                } catch (err) {
                  setSaveError(err?.message || 'Failed to save VFX file.');
                }
              }}
            >
              {dirty ? 'Save .vfx.json*' : 'Save .vfx.json'}
            </Button>
          )}
          <Button
            size="small"
            variant={onSave ? 'secondary' : 'primary'}
            onClick={() => onExportPxc?.(pxcSource, skillName)}
          >
            Export .pxc
          </Button>
          {onSave && (
            <Button
              size="small"
              variant="secondary"
              title="Save this timeline as a new vfx/<name>.vfx.json file"
              onClick={async () => {
                const payload = buildSavePayload();
                const slug =
                  String(payload.name || 'effect')
                    .toLowerCase()
                    .replace(/[^a-z0-9_-]+/g, '_')
                    .replace(/^_+|_+$/g, '') || 'effect';
                try {
                  await onSave({ ...payload, id: `vfx_${slug}`, newPath: `vfx/${slug}.vfx.json` });
                  setSaveError('');
                  setDirty(false);
                  toast.success(`Saved vfx/${slug}.vfx.json`);
                } catch (err) {
                  setSaveError(err?.message || 'Failed to save new VFX file.');
                }
              }}
            >
              Save as new…
            </Button>
          )}
          {saveError && (
            <span role="alert" className="vfx-skill-editor__error">
              {saveError}
            </span>
          )}
        </div>
      </div>

      <div className="vfx-skill-editor__subbar">
        <div className="vfx-skill-editor__keyframes-add">
          <span className="vfx-skill-editor__subbar-label">Add keyframe</span>
          {[
            '@camera',
            '@sprite',
            '@vfx',
            '@transition',
            '@hitstop',
            '@timescale',
            '@damage',
            '@audio',
            '@effect',
            '@atmosphere',
            '@bloom',
            '@focal',
            '@light',
            '@skybox',
            '@script',
          ].map(cmd => (
            <Button key={cmd} size="small" variant="secondary" onClick={() => addKeyframe(cmd)}>
              + {cmd}
            </Button>
          ))}
        </div>
        <div className="vfx-skill-editor__actions">
          <Button
            size="small"
            variant={showLibrary ? 'primary' : 'secondary'}
            aria-pressed={showLibrary}
            onClick={() => setShowLibrary(v => !v)}
          >
            {showLibrary ? 'Hide Library' : 'Effect Library'}
          </Button>
          <Button
            size="small"
            variant="ghost"
            onClick={cloneSelectedVfx}
            title="Clone the selected @vfx keyframe with a new seed"
          >
            Clone VFX
          </Button>
          {onOpenAsset && companionPxc && (
            <Button
              size="small"
              variant="ghost"
              onClick={() => onOpenAsset(companionPxc)}
              title={`Open ${companionPxc}`}
            >
              <ExternalLink size={11} /> Cutaway .pxc
            </Button>
          )}
          {onOpenAsset && hasSkillsDb && (
            <Button
              size="small"
              variant="ghost"
              onClick={() => onOpenAsset('data/skills.json')}
              title="Open Skills Database"
            >
              <ExternalLink size={11} /> Skills DB
            </Button>
          )}
          {onOpenAsset && hasItemsDb && (
            <Button
              size="small"
              variant="ghost"
              onClick={() => onOpenAsset('data/items.json')}
              title="Open Items Database"
            >
              <ExternalLink size={11} /> Items DB
            </Button>
          )}
          <Button
            size="small"
            variant={rawMode ? 'primary' : 'secondary'}
            aria-pressed={rawMode}
            onClick={() => setRawMode(v => !v)}
          >
            {rawMode ? 'Typed' : 'Raw'}
          </Button>
          <Button
            size="small"
            variant="ghost"
            aria-pressed={showDsl}
            onClick={() => setShowDsl(v => !v)}
          >
            {showDsl ? 'Hide .pxc' : 'Show .pxc'}
          </Button>
        </div>
      </div>

      <div className="vfx-skill-editor__body">
        {usedBy && usedBy.length > 0 && (
          <div className="vfx-skill-editor__used-by">
            <span className="vfx-skill-editor__used-by-label">Used by:</span>
            {usedBy.map(ref => {
              const refPath = typeof ref === 'string' ? ref : ref.path;
              const refLabel = typeof ref === 'string' ? ref : ref.label || ref.path;
              return (
                <Button
                  key={refPath}
                  size="small"
                  variant="ghost"
                  disabled={!onOpenAsset}
                  onClick={() => onOpenAsset?.(refPath)}
                  title={`Open ${refPath}`}
                >
                  <ExternalLink size={11} /> {refLabel}
                </Button>
              );
            })}
          </div>
        )}
        {showLibrary && (
          <div className="vfx-skill-editor__library" aria-label="Effect library">
            <div className="vfx-skill-editor__library-head">
              <span className="vfx-skill-editor__subbar-label">Effect Library</span>
              <select
                aria-label="Library category"
                value={libraryCategory}
                onChange={e => setLibraryCategory(e.target.value)}
                className="ps-input vfx-input--120"
              >
                {libraryCategories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat === 'all' ? 'All categories' : cat}
                  </option>
                ))}
              </select>
            </div>
            <div className="vfx-skill-editor__library-grid">
              {libraryEffects.map(def => (
                <div key={def.id} className="vfx-skill-editor__library-card">
                  <div className="vfx-skill-editor__library-swatches">
                    {(def.overrides?.palette || []).map((hex, i) => (
                      <span
                        key={`${def.id}-sw-${i}`}
                        className="vfx-skill-editor__library-swatch"
                        style={{ background: hex }}
                      />
                    ))}
                  </div>
                  <div className="vfx-skill-editor__library-meta">
                    <strong>{def.label}</strong>
                    <span title={def.description}>{def.description}</span>
                  </div>
                  <Button
                    size="small"
                    variant="secondary"
                    onClick={() => insertLibraryEffect(def.id, def)}
                    title={`Insert @vfx ${def.id} at ${playheadMs}ms`}
                  >
                    + Insert
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="vfx-skill-editor__stage-card">
          <div className="vfx-skill-editor__canvas-wrap">
            <canvas
              ref={canvasRef}
              width={560}
              height={220}
              aria-label="VFX Live Preview"
              className="vfx-skill-editor__canvas"
            />
          </div>
          <div className="vfx-skill-editor__stage-bar">
            <label className="ps-row-xs">
              Caster:
              <select
                aria-label="Preview caster sprite"
                className="ps-input vfx-input--compact-120"
                value={previewCaster}
                onChange={e => setPreviewCaster(e.target.value)}
              >
                <option value="hero">hero</option>
                {characterIds.length > 0 && (
                  <optgroup label="Characters">
                    {characterIds
                      .filter(id => id !== 'hero')
                      .map(id => (
                        <option key={`char-${id}`} value={id}>
                          {id}
                        </option>
                      ))}
                  </optgroup>
                )}
                {spriteIds.filter(id => id !== 'hero' && !characterIds.includes(id)).length > 0 && (
                  <optgroup label="Sprites">
                    {spriteIds
                      .filter(id => id !== 'hero' && !characterIds.includes(id))
                      .map(id => (
                        <option key={`spr-${id}`} value={id}>
                          {id}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
            </label>
            <label className="vfx-skill-editor__coord-label">
              Caster XY:
              <input
                type="number"
                min={0}
                max={7}
                aria-label="Preview caster X"
                value={casterCoord.x}
                onChange={e =>
                  setCasterCoord(c => ({
                    ...c,
                    x: Math.max(0, Math.min(7, Number(e.target.value) || 0)),
                  }))
                }
                className="ps-input vfx-input--compact-42"
              />
              <input
                type="number"
                min={0}
                max={7}
                aria-label="Preview caster Y"
                value={casterCoord.y}
                onChange={e =>
                  setCasterCoord(c => ({
                    ...c,
                    y: Math.max(0, Math.min(7, Number(e.target.value) || 0)),
                  }))
                }
                className="ps-input vfx-input--compact-42"
              />
            </label>
            <label className="vfx-skill-editor__coord-label">
              Target XY:
              <input
                type="number"
                min={0}
                max={7}
                aria-label="Preview target X"
                value={targetCoord.x}
                onChange={e =>
                  setTargetCoord(c => ({
                    ...c,
                    x: Math.max(0, Math.min(7, Number(e.target.value) || 0)),
                  }))
                }
                className="ps-input vfx-input--compact-42"
              />
              <input
                type="number"
                min={0}
                max={7}
                aria-label="Preview target Y"
                value={targetCoord.y}
                onChange={e =>
                  setTargetCoord(c => ({
                    ...c,
                    y: Math.max(0, Math.min(7, Number(e.target.value) || 0)),
                  }))
                }
                className="ps-input vfx-input--compact-42"
              />
            </label>
          </div>
          <div className="vfx-skill-editor__transport">
            <Button
              size="small"
              variant="primary"
              onClick={() => setIsPlaying(p => !p)}
              aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
            >
              {isPlaying ? <Pause size={12} /> : <Play size={12} />}
              {isPlaying ? 'Pause' : 'Play'}
            </Button>
            <Button
              size="small"
              variant="secondary"
              onClick={() => {
                setIsPlaying(false);
                setPlayheadMs(0);
              }}
              aria-label="Replay preview"
            >
              <RotateCcw size={12} />
              Reset
            </Button>
            <span className="vfx-skill-editor__playhead">Playhead: {playheadMs}ms</span>
            <input
              type="range"
              min={0}
              max={maxTimeMs}
              step={25}
              value={playheadMs}
              onChange={e => {
                setIsPlaying(false);
                setPlayheadMs(Number(e.target.value));
              }}
              className="ps-flex-1"
            />
          </div>
          {/* Visual multi-lane keyframe timeline */}
          <div className="vfx-skill-editor__timeline" aria-label="Visual keyframe timeline">
            {TIMELINE_LANES.filter(
              lane =>
                tracks.some(t => t.command === lane.cmd) ||
                ['@camera', '@vfx', '@damage'].includes(lane.cmd)
            ).map(lane => {
              const laneSteps = tracks.filter(t => t.command === lane.cmd);
              const playheadPct = Math.min(100, Math.max(0, (playheadMs / maxTimeMs) * 100));
              return (
                <div key={lane.cmd} className="vfx-skill-editor__timeline-lane">
                  <span className="vfx-skill-editor__lane-label">{lane.label}</span>
                  <div
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.currentTarget.click();
                      }
                    }}
                    className="vfx-skill-editor__lane-bar"
                    onClick={e => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      setIsPlaying(false);
                      setPlayheadMs(Math.round((pct * maxTimeMs) / 25) * 25);
                    }}
                  >
                    <div
                      className="vfx-skill-editor__lane-playhead"
                      style={{ left: `${playheadPct}%` }}
                    />
                    {laneSteps.map(step => {
                      const pct = Math.min(98, Math.max(2, ((step.timeMs || 0) / maxTimeMs) * 100));
                      const isSel = selectedTrackId === step.id;
                      return (
                        <button
                          key={step.id}
                          type="button"
                          className={`vfx-skill-editor__kf-pill${isSel ? ' is-selected' : ''}`}
                          style={{ left: `${pct}%`, background: lane.color }}
                          title={`${step.command} @ ${step.timeMs}ms: ${step.args}`}
                          onClick={e => {
                            e.stopPropagation();
                            setIsPlaying(false);
                            setSelectedTrackId(step.id);
                            setPlayheadMs(Number(step.timeMs) || 0);
                          }}
                        >
                          {step.timeMs}ms
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className={`vfx-skill-editor__split${showDsl ? '' : ' is-single'}`}>
          <div className="vfx-skill-editor__tracks">
            {tracks.map((step, idx) => {
              const active =
                selectedTrackId === step.id ||
                (playheadMs >= (step.timeMs || 0) && playheadMs <= (step.timeMs || 0) + 350);
              return (
                <div
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.currentTarget.click();
                    }
                  }}
                  key={step.id}
                  onClick={() => setSelectedTrackId(step.id)}
                  className={`vfx-skill-editor__track-row${active ? ' is-active' : ''}`}
                >
                  <input
                    type="number"
                    aria-label="Time in ms"
                    value={step.timeMs}
                    onChange={e =>
                      commitState(
                        skillName,
                        tracks.map((t, i) =>
                          i === idx ? { ...t, timeMs: Number(e.target.value) } : t
                        )
                      )
                    }
                    className="ps-input vfx-input--track-cmd"
                  />
                  <code className="vfx-skill-editor__cmd-badge">{step.command}</code>
                  {rawMode ? (
                    <input
                      type="text"
                      value={step.args}
                      onChange={e =>
                        commitState(
                          skillName,
                          tracks.map((t, i) => (i === idx ? { ...t, args: e.target.value } : t))
                        )
                      }
                      className="ps-input vfx-input--track-args"
                    />
                  ) : (
                    <TypedArgsEditor
                      step={step}
                      spriteIds={spriteIds}
                      audioFiles={audioFiles}
                      scriptFiles={scriptFiles}
                      onOpenAsset={onOpenAsset}
                      onChangeArgs={nextArgs =>
                        commitState(
                          skillName,
                          tracks.map((t, i) => (i === idx ? { ...t, args: nextArgs } : t))
                        )
                      }
                    />
                  )}
                  <Button
                    size="small"
                    variant="ghost"
                    aria-label="Duplicate keyframe"
                    title="Duplicate keyframe (+100ms)"
                    onClick={() => {
                      const copy = {
                        ...step,
                        id: `t_${Date.now()}_${tracks.length}`,
                        timeMs: (step.timeMs || 0) + 100,
                      };
                      const next = [...tracks];
                      next.splice(idx + 1, 0, copy);
                      commitState(skillName, next);
                    }}
                  >
                    ⧉
                  </Button>
                  <Button
                    size="small"
                    variant="danger"
                    aria-label="Delete keyframe"
                    onClick={() =>
                      commitState(
                        skillName,
                        tracks.filter((_, i) => i !== idx)
                      )
                    }
                  >
                    ×
                  </Button>
                </div>
              );
            })}
          </div>
          {spriteIds.length > 0 && (
            <datalist id="vfx-sprite-ids">
              {spriteIds.map(id => (
                <option key={id} value={id} />
              ))}
            </datalist>
          )}
          {audioFiles.length > 0 && (
            <datalist id="vfx-audio-files">
              {audioFiles.map(af => (
                <option key={af} value={af} />
              ))}
            </datalist>
          )}
          {scriptFiles.length > 0 && (
            <datalist id="vfx-script-files">
              {scriptFiles.map(sf => (
                <option key={sf} value={sf} />
              ))}
            </datalist>
          )}

          {showDsl && <pre className="vfx-skill-editor__pxc">{pxcSource}</pre>}
        </div>
      </div>
    </div>
  );
}

VFXSkillEditor.propTypes = {
  documentPath: PropTypes.string,
  initialSkillName: PropTypes.string,
  initialTracks: PropTypes.array,
  initialPxcContent: PropTypes.string,
  initialMetadata: PropTypes.object,
  packageFiles: PropTypes.arrayOf(PropTypes.string),
  usedBy: PropTypes.array,
  onSave: PropTypes.func,
  onExportPxc: PropTypes.func,
  onOpenAsset: PropTypes.func,
  onSelectVfxFile: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
};
