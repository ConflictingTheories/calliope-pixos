import { listTransitions } from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import { formatBracketArgs } from './vfxTimelineUtils.js';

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

export const STAGE_FX_COMMANDS = new Set([
  '@transition',
  '@effect',
  '@timescale',
  '@atmosphere',
  '@bloom',
  '@focal',
  '@light',
  '@skybox',
]);

/**
 * Typed parameter fields for stage-level visual/timing commands
 * (`@transition`, `@effect`, `@timescale`, `@atmosphere`, `@bloom`, `@focal`,
 * `@light`, `@skybox`).
 * @param {{ command: string, parsed: Record<string, any>, onChangeArgs: Function }} props
 * @returns {JSX.Element | null}
 */
export default function VfxStageArgsFields({ command, parsed, onChangeArgs }) {
  if (command === '@transition') {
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

  if (command === '@effect') {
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

  if (command === '@timescale') {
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

  if (command === '@atmosphere') {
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

  if (command === '@bloom') {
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

  if (command === '@focal') {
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

  if (command === '@light') {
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

  if (command === '@skybox') {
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

  return null;
}
