import { ExternalLink } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { parseBracketArgs, formatBracketArgs } from './vfxTimelineUtils.js';
import VfxCameraArgsFields from './VfxCameraArgsFields.jsx';
import VfxEffectArgsFields from './VfxEffectArgsFields.jsx';
import VfxStageArgsFields, { STAGE_FX_COMMANDS } from './VfxStageArgsFields.jsx';

const EMPTY_FILES = [];

/**
 * Typed parameter editor for individual VFX timeline keyframe commands.
 * @param {{ step: Record<string, any>, onChangeArgs: Function, spriteIds?: Array<string>, audioFiles?: Array<string>, scriptFiles?: Array<string>, onOpenAsset?: Function|null }} props
 * @returns {JSX.Element}
 */
export default function TypedArgsEditor({
  step,
  onChangeArgs,
  spriteIds = EMPTY_FILES,
  scriptFiles = EMPTY_FILES,
  onOpenAsset = null,
}) {
  const parsed = parseBracketArgs(step.args);

  if (step.command === '@camera') {
    return <VfxCameraArgsFields parsed={parsed} onChangeArgs={onChangeArgs} />;
  }

  if (step.command === '@vfx') {
    return <VfxEffectArgsFields parsed={parsed} onChangeArgs={onChangeArgs} />;
  }

  if (STAGE_FX_COMMANDS.has(step.command)) {
    return (
      <VfxStageArgsFields command={step.command} parsed={parsed} onChangeArgs={onChangeArgs} />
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
    const amt = parsed.positional[0] || '$damage';
    const anchor = parsed.anchor || 'target';
    const emitDmg = (nextAmt, patch = {}) =>
      onChangeArgs(
        formatBracketArgs([nextAmt], {
          anchor: patch.anchor ?? anchor,
          kind: patch.kind !== undefined ? patch.kind : parsed.kind || '$kind',
          ...(parsed.x !== undefined ? { x: parsed.x } : {}),
          ...(parsed.y !== undefined ? { y: parsed.y } : {}),
        })
      );
    return (
      <div className="vfx-skill-editor__inline-group ps-row-wrap-grow">
        <label className="ps-text-xxs">
          Amount{' '}
          <input
            type="text"
            aria-label="Damage amount"
            value={amt}
            placeholder="$damage"
            onChange={e => emitDmg(e.target.value)}
            className="vfx-input vfx-input--72"
          />
        </label>
        <button
          type="button"
          className="vfx-token-chip"
          title="Bind to runtime combat damage"
          onClick={() => emitDmg('$damage', { kind: '$kind' })}
        >
          $damage
        </button>
        <button
          type="button"
          className="vfx-token-chip"
          title="Bind to runtime heal amount"
          onClick={() => emitDmg('+$heal', { kind: 'heal' })}
        >
          +$heal
        </button>
        <button
          type="button"
          className="vfx-token-chip"
          title="Random roll range"
          onClick={() => emitDmg('rand(800,1500)')}
        >
          rand()
        </button>
        <select
          aria-label="Damage anchor"
          value={anchor}
          onChange={e => emitDmg(amt, { anchor: e.target.value })}
          className="vfx-input vfx-input--88"
        >
          <option value="target">target</option>
          <option value="all_targets">all_targets</option>
          <option value="caster">caster</option>
        </select>
        <select
          aria-label="Damage kind"
          value={parsed.kind || '$kind'}
          onChange={e => emitDmg(amt, { kind: e.target.value })}
          className="vfx-input vfx-input--72"
        >
          <option value="$kind">$kind (auto)</option>
          <option value="">normal</option>
          <option value="crit">crit</option>
          <option value="heal">heal</option>
        </select>
      </div>
    );
  }

  if (step.command === '@sprite') {
    const spriteName = parsed.positional[0] || '$caster';
    const matchingSpritePath = `sprites/${spriteName}.json`;
    const hasSpriteAsset = spriteIds.includes(spriteName);
    const emitSpr = nextSprite =>
      onChangeArgs(
        formatBracketArgs([nextSprite, parsed.positional[1] || 'anim'], {
          name: parsed.name ?? 'skill',
        })
      );
    return (
      <div className="ps-row-wrap-grow">
        <input
          type="text"
          list="vfx-sprite-ids"
          aria-label="Sprite ID"
          placeholder="$caster"
          value={spriteName}
          onChange={e => emitSpr(e.target.value)}
          className="vfx-input vfx-input--88"
        />
        <button type="button" className="vfx-token-chip" onClick={() => emitSpr('$caster')}>
          $caster
        </button>
        <button type="button" className="vfx-token-chip" onClick={() => emitSpr('$target')}>
          $target
        </button>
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
