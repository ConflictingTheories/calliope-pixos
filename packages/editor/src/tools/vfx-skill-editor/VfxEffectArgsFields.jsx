import {
  listPixelVfx,
  listPixelVfxCategories,
  getPixelVfxInfo,
} from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import { formatBracketArgs } from './vfxTimelineUtils.js';

/**
 * Typed parameter fields for `@vfx` keyframes.
 * @param {{ parsed: Record<string, any>, onChangeArgs: Function }} props
 * @returns {JSX.Element}
 */
export default function VfxEffectArgsFields({ parsed, onChangeArgs }) {
  const kind = parsed.positional[0] || 'fire';
  const isPickExpr = kind.toLowerCase().startsWith('pick(');
  const categories = listPixelVfxCategories();

  const emit = patch => {
    const base = {
      ...(parsed.anchor ? { anchor: parsed.anchor } : {}),
      ...(parsed.aoe ? { aoe: parsed.aoe } : {}),
      ...(parsed.radius !== undefined ? { radius: parsed.radius } : {}),
      ...(parsed.x !== undefined ? { x: parsed.x } : {}),
      ...(parsed.y !== undefined ? { y: parsed.y } : {}),
      ...(parsed.z !== undefined ? { z: parsed.z } : {}),
      count: parsed.count ?? 48,
    };
    const extra = {};
    for (const key of [
      'scale',
      'scalejitter',
      'spread',
      'stagger',
      'steps',
      'intensity',
      'duration',
      'palette',
      'seed',
    ]) {
      if (parsed[key] !== undefined) extra[key] = parsed[key];
    }
    if (parsed.loop !== undefined) extra.loop = parsed.loop;
    const merged = { ...base, ...extra, ...patch };
    delete merged.kind;
    onChangeArgs(formatBracketArgs([patch.kind ?? kind], merged));
  };

  const palette = String(parsed.palette || '')
    .split(',')
    .map(c => c.trim())
    .filter(Boolean);
  const info = getPixelVfxInfo(kind);
  const isRandomSeed = parsed.seed === 'random' || parsed.seed === 'rnd';

  return (
    <div className="ps-row-wrap-grow">
      {isPickExpr ? (
        <input
          type="text"
          aria-label="VFX variant pool"
          value={kind}
          onChange={e => emit({ kind: e.target.value })}
          className="vfx-input vfx-input--120"
          title="Random variant expression e.g. pick(fire,crimson_flame,spark)"
        />
      ) : (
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
      )}
      <select
        aria-label="VFX anchor"
        value={parsed.anchor || 'target'}
        onChange={e => emit({ anchor: e.target.value })}
        className="vfx-input vfx-input--88"
        title="Spatial anchor (target, caster, projectile beam, ground AoE, or screen)"
      >
        <option value="target">target</option>
        <option value="caster">caster</option>
        <option value="caster_to_target">caster→target</option>
        <option value="ground_aoe">ground_aoe</option>
        <option value="screen">screen</option>
      </select>
      <select
        aria-label="VFX AoE shape"
        value={parsed.aoe || 'single'}
        onChange={e => emit({ aoe: e.target.value === 'single' ? undefined : e.target.value })}
        className="vfx-input vfx-input--72"
        title="Area of effect shape"
      >
        <option value="single">single</option>
        <option value="radius">radius</option>
        <option value="cone">cone</option>
        <option value="line">line</option>
        <option value="ring">ring</option>
        <option value="cross">cross</option>
        <option value="all_targets">all_targets</option>
      </select>
      {parsed.aoe && parsed.aoe !== 'single' && parsed.aoe !== 'all_targets' && (
        <label className="ps-text-xxs">
          Rad{' '}
          <input
            type="number"
            min={1}
            max={5}
            aria-label="VFX AoE radius"
            value={Number(parsed.radius ?? 1)}
            onChange={e => emit({ radius: e.target.value })}
            className="vfx-input vfx-input--42"
          />
        </label>
      )}
      <label className="ps-text-xxs">
        Count{' '}
        <input
          type="number"
          aria-label="VFX particle count"
          value={Number(parsed.count ?? 48)}
          onChange={e => emit({ count: e.target.value })}
          className="vfx-input vfx-input--48"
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
          className="vfx-input vfx-input--48"
        />
      </label>
      <label className="ps-text-xxs" title="Random scale jitter (+/-)">
        Jitter{' '}
        <input
          type="number"
          step="0.05"
          min={0}
          max={0.8}
          aria-label="VFX scale jitter"
          value={parsed.scalejitter !== undefined ? Number(parsed.scalejitter) : ''}
          placeholder="0"
          onChange={e => emit({ scalejitter: e.target.value === '' ? undefined : e.target.value })}
          className="vfx-input vfx-input--48"
        />
      </label>
      <label className="ps-text-xxs" title="Random spatial spread radius">
        Spread{' '}
        <input
          type="number"
          step="0.1"
          min={0}
          max={3}
          aria-label="VFX spread"
          value={parsed.spread !== undefined ? Number(parsed.spread) : ''}
          placeholder="0"
          onChange={e => emit({ spread: e.target.value === '' ? undefined : e.target.value })}
          className="vfx-input vfx-input--44"
        />
      </label>
      <label className="vfx-skill-editor__check" title="Fresh random variation on every cast">
        <input
          type="checkbox"
          aria-label="VFX random seed"
          checked={isRandomSeed}
          onChange={e => emit({ seed: e.target.checked ? 'random' : undefined })}
        />
        Rnd
      </label>
      {!isRandomSeed && (
        <label className="ps-text-xxs" title="Deterministic RNG seed">
          Seed{' '}
          <input
            type="number"
            aria-label="VFX seed"
            value={parsed.seed !== undefined ? Number(parsed.seed) : ''}
            placeholder="auto"
            onChange={e => emit({ seed: e.target.value === '' ? undefined : e.target.value })}
            className="vfx-input vfx-input--48"
          />
        </label>
      )}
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
