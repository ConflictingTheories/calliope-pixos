import PropTypes from 'prop-types';
import { ExternalLink } from 'lucide-react';
import {
  listPixelVfx,
  listTransitions,
  listPixelVfxCategories,
  getPixelVfxInfo,
} from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import { Button } from '@pixospritz/ui';
import { parseBracketArgs, formatBracketArgs } from './vfxTimelineUtils.js';

const EMPTY_FILES = [];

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

const ATMOSPHERE_PRESETS = ['day', 'dawn', 'dusk', 'night', 'storm', 'cavern', 'sanctum', 'void'];

/**
 * Typed parameter editor for individual VFX timeline keyframe commands.
 * @param {{ step: Record<string, any>, onChangeArgs: Function, spriteIds?: Array<string>, audioFiles?: Array<string>, scriptFiles?: Array<string>, onOpenAsset?: Function|null }} props
 * @returns {JSX.Element}
 */
export default function TypedArgsEditor({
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
          {ATMOSPHERE_PRESETS.map(p => (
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
