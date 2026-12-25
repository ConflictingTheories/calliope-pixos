import { useMemo } from 'react';
import { Button } from '@pixospritz/ui';
import { VfxPicker } from '../../shared/components/VfxPicker.jsx';
import {
  EVENT_ACTIONS,
  EVENT_CONDITIONS,
  VISUAL_EVENT_TEMPLATES,
  compileEventSheetToPxs,
  createDefaultAction,
  createDefaultRule,
  parseEventSheetFromPxs,
} from './visualEventCompiler.js';
import './VisualEventBuilder.css';

const ATMOSPHERE_PRESETS = ['day', 'dawn', 'sunset', 'dusk', 'night', 'dungeon', 'storm', 'astral'];

/**
 * @param {{ action: Record<string, any>, onChange: Function }} props - Component props.
 * @returns {JSX.Element|null}
 */
function ActionFields({ action, onChange }) {
  const patch = extra => onChange({ ...action, ...extra });

  switch (action.type) {
    case 'dialogue':
      return (
        <>
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="Dialogue speaker"
            placeholder="Speaker"
            value={action.speaker ?? ''}
            onChange={e => patch({ speaker: e.target.value })}
          />
          <input
            type="text"
            className="ps-visual-events__input ps-visual-events__input--grow"
            aria-label="Dialogue text"
            placeholder="Dialogue line…"
            value={action.text ?? ''}
            onChange={e => patch({ text: e.target.value })}
          />
        </>
      );
    case 'set_flag':
      return (
        <>
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="Flag name"
            placeholder="flag_key"
            value={action.flag ?? ''}
            onChange={e => patch({ flag: e.target.value })}
          />
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="Flag value"
            placeholder="true / 1 / text"
            value={String(action.value ?? 'true')}
            onChange={e => patch({ value: e.target.value })}
          />
        </>
      );
    case 'set_state':
      return (
        <>
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="State key"
            placeholder="gold"
            value={action.key ?? ''}
            onChange={e => patch({ key: e.target.value })}
          />
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="State value"
            placeholder="100"
            value={String(action.value ?? '')}
            onChange={e => patch({ value: e.target.value })}
          />
        </>
      );
    case 'give_item':
      return (
        <input
          type="text"
          className="ps-visual-events__input ps-visual-events__input--grow"
          aria-label="Item ID"
          placeholder="potion"
          value={action.itemId ?? ''}
          onChange={e => patch({ itemId: e.target.value })}
        />
      );
    case 'remove_item':
      return (
        <>
          <input
            type="text"
            className="ps-visual-events__input ps-visual-events__input--grow"
            aria-label="Item ID"
            placeholder="key"
            value={action.itemId ?? ''}
            onChange={e => patch({ itemId: e.target.value })}
          />
          <input
            type="number"
            className="ps-visual-events__input ps-visual-events__input--num"
            aria-label="Quantity"
            min={1}
            value={action.qty ?? 1}
            onChange={e => patch({ qty: Number(e.target.value) || 1 })}
          />
        </>
      );
    case 'play_vfx':
      return (
        <>
          <VfxPicker
            label=""
            value={action.preset ?? ''}
            onChange={val => patch({ preset: val || 'sparkle' })}
            allowEmpty={false}
            showPreview={false}
          />
          <input
            type="number"
            className="ps-visual-events__input ps-visual-events__input--num"
            aria-label="Particle count"
            min={1}
            value={action.count ?? 24}
            onChange={e => patch({ count: Number(e.target.value) || 24 })}
          />
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="VFX origin sprite ID"
            placeholder="origin (optional)"
            value={action.origin ?? ''}
            onChange={e => patch({ origin: e.target.value })}
          />
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="VFX target sprite ID"
            placeholder="target (optional)"
            value={action.target ?? ''}
            onChange={e => patch({ target: e.target.value })}
          />
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="VFX element"
            placeholder="element (optional)"
            value={action.element ?? ''}
            onChange={e => patch({ element: e.target.value })}
          />
        </>
      );
    case 'transition_zone':
      return (
        <>
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="Target zone ID"
            placeholder="zone_id"
            value={action.zoneId ?? ''}
            onChange={e => patch({ zoneId: e.target.value })}
          />
          <input
            type="number"
            className="ps-visual-events__input ps-visual-events__input--num"
            aria-label="Target X"
            value={action.x ?? 0}
            onChange={e => patch({ x: Number(e.target.value) || 0 })}
          />
          <input
            type="number"
            className="ps-visual-events__input ps-visual-events__input--num"
            aria-label="Target Y"
            value={action.y ?? 0}
            onChange={e => patch({ y: Number(e.target.value) || 0 })}
          />
        </>
      );
    case 'play_sfx':
    case 'play_bgm':
      return (
        <input
          type="text"
          className="ps-visual-events__input ps-visual-events__input--grow"
          aria-label="Audio path"
          placeholder={action.type === 'play_bgm' ? 'audio/music/theme.ogg' : 'audio/sfx/chime.ogg'}
          value={action.src ?? ''}
          onChange={e => patch({ src: e.target.value })}
        />
      );
    case 'stop_bgm':
      return <span className="ps-text-xs-muted">Stops active background music</span>;
    case 'show_banner':
    case 'toast':
      return (
        <>
          <input
            type="text"
            className="ps-visual-events__input ps-visual-events__input--grow"
            aria-label={action.type === 'toast' ? 'Toast text' : 'Banner text'}
            placeholder="Message…"
            value={action.text ?? ''}
            onChange={e => patch({ text: e.target.value })}
          />
          <input
            type="number"
            className="ps-visual-events__input ps-visual-events__input--num"
            aria-label="Duration ms"
            min={100}
            step={100}
            value={action.durationMs ?? 1400}
            onChange={e => patch({ durationMs: Number(e.target.value) || 1400 })}
          />
        </>
      );
    case 'open_menu':
      return (
        <input
          type="text"
          className="ps-visual-events__input ps-visual-events__input--grow"
          aria-label="Menu ID"
          placeholder="pause / shop / inventory"
          value={action.menuId ?? ''}
          onChange={e => patch({ menuId: e.target.value })}
        />
      );
    case 'play_cutscene':
      return (
        <input
          type="text"
          className="ps-visual-events__input ps-visual-events__input--grow"
          aria-label="Cutscene path"
          placeholder="cutscenes/intro.pxc"
          value={action.path ?? ''}
          onChange={e => patch({ path: e.target.value })}
        />
      );
    case 'camera_focus':
      return (
        <>
          <input
            type="text"
            className="ps-visual-events__input ps-visual-events__input--grow"
            aria-label="Camera focus target"
            placeholder="hero / npc_id"
            value={action.target ?? ''}
            onChange={e => patch({ target: e.target.value })}
          />
          <input
            type="number"
            className="ps-visual-events__input ps-visual-events__input--num"
            aria-label="Duration ms"
            min={0}
            step={50}
            value={action.duration ?? 450}
            onChange={e => patch({ duration: Number(e.target.value) || 0 })}
          />
        </>
      );
    case 'screen_shake':
      return (
        <>
          <input
            type="number"
            className="ps-visual-events__input ps-visual-events__input--num"
            aria-label="Shake intensity"
            min={0.05}
            max={2}
            step={0.05}
            value={action.intensity ?? 0.35}
            onChange={e => patch({ intensity: Number(e.target.value) || 0.35 })}
          />
          <input
            type="number"
            className="ps-visual-events__input ps-visual-events__input--num"
            aria-label="Shake duration ms"
            min={50}
            step={50}
            value={action.duration ?? 300}
            onChange={e => patch({ duration: Number(e.target.value) || 300 })}
          />
        </>
      );
    case 'set_atmosphere_preset':
      return (
        <select
          aria-label="Atmosphere preset"
          className="ps-visual-events__select"
          value={action.preset ?? 'sunset'}
          onChange={e => patch({ preset: e.target.value })}
        >
          {ATMOSPHERE_PRESETS.map(p => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      );
    case 'flash_screen':
      return (
        <>
          <input
            type="color"
            aria-label="Flash color"
            value={action.color ?? '#ffffff'}
            onChange={e => patch({ color: e.target.value })}
          />
          <input
            type="number"
            className="ps-visual-events__input ps-visual-events__input--num"
            aria-label="Flash duration ms"
            min={50}
            step={50}
            value={action.duration ?? 220}
            onChange={e => patch({ duration: Number(e.target.value) || 220 })}
          />
        </>
      );
    case 'play_sprite_anim':
      return (
        <>
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="Sprite ID"
            placeholder="hero"
            value={action.spriteId ?? ''}
            onChange={e => patch({ spriteId: e.target.value })}
          />
          <input
            type="text"
            className="ps-visual-events__input ps-visual-events__input--grow"
            aria-label="Animation name"
            placeholder="cheer / attack / idle"
            value={action.anim ?? ''}
            onChange={e => patch({ anim: e.target.value })}
          />
        </>
      );
    case 'apply_status':
      return (
        <>
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="Target ID"
            placeholder="hero"
            value={action.targetId ?? ''}
            onChange={e => patch({ targetId: e.target.value })}
          />
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="Status ID"
            placeholder="haste / poison"
            value={action.statusId ?? ''}
            onChange={e => patch({ statusId: e.target.value })}
          />
          <input
            type="number"
            className="ps-visual-events__input ps-visual-events__input--num"
            aria-label="Turns"
            min={1}
            value={action.duration ?? 3}
            onChange={e => patch({ duration: Number(e.target.value) || 1 })}
          />
        </>
      );
    case 'unlock_trophy':
      return (
        <input
          type="text"
          className="ps-visual-events__input ps-visual-events__input--grow"
          aria-label="Trophy ID"
          placeholder="first_victory"
          value={action.trophyId ?? ''}
          onChange={e => patch({ trophyId: e.target.value })}
        />
      );
    case 'hit_stop':
    case 'wait':
      return (
        <input
          type="number"
          className="ps-visual-events__input ps-visual-events__input--num"
          aria-label="Duration ms"
          min={16}
          step={50}
          value={action.duration ?? (action.type === 'hit_stop' ? 120 : 500)}
          onChange={e => patch({ duration: Number(e.target.value) || 120 })}
        />
      );
    case 'set_time_scale':
      return (
        <>
          <input
            type="number"
            className="ps-visual-events__input ps-visual-events__input--num"
            aria-label="Time scale"
            min={0.05}
            max={4}
            step={0.05}
            value={action.scale ?? 0.35}
            onChange={e => patch({ scale: Number(e.target.value) || 0.35 })}
          />
          <input
            type="number"
            className="ps-visual-events__input ps-visual-events__input--num"
            aria-label="Duration ms"
            min={0}
            step={100}
            value={action.duration ?? 600}
            onChange={e => patch({ duration: Number(e.target.value) || 0 })}
          />
        </>
      );
    case 'call_pack_fn':
      return (
        <>
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="Pack library namespace"
            placeholder="namespace (e.g. quests)"
            value={action.namespace ?? ''}
            onChange={e => patch({ namespace: e.target.value })}
          />
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="Pack library function"
            placeholder="function (e.g. start)"
            value={action.fn ?? ''}
            onChange={e => patch({ fn: e.target.value })}
          />
          <input
            type="text"
            className="ps-visual-events__input ps-visual-events__input--grow"
            aria-label="Function arguments"
            placeholder='Lua args (e.g. "main_quest")'
            value={action.args ?? ''}
            onChange={e => patch({ args: e.target.value })}
          />
        </>
      );
    case 'emit_hook':
      return (
        <>
          <input
            type="text"
            className="ps-visual-events__input"
            aria-label="Hook event name"
            placeholder="hook (e.g. quest:started)"
            value={action.hook ?? ''}
            onChange={e => patch({ hook: e.target.value })}
          />
          <input
            type="text"
            className="ps-visual-events__input ps-visual-events__input--grow"
            aria-label="Hook payload"
            placeholder='Lua table (e.g. { id = "q1" })'
            value={action.payload ?? ''}
            onChange={e => patch({ payload: e.target.value })}
          />
        </>
      );
    default:
      return null;
  }
}

/**
 * @param {{ content: string, onChangeCode: Function }} props - Component props.
 * @returns {JSX.Element}
 */
export default function VisualEventBuilder({ content, onChangeCode }) {
  const parsedRules = useMemo(() => parseEventSheetFromPxs(content), [content]);
  const isHandWritten = Boolean(content && content.trim().length > 0 && parsedRules === null);
  const rules = parsedRules || [];

  const commitRules = nextRules => {
    onChangeCode?.(compileEventSheetToPxs(nextRules));
  };

  const addRule = () => {
    const nextId = `rule-${rules.length + 1}`;
    commitRules([...rules, createDefaultRule(nextId)]);
  };

  const addTemplateRule = template => {
    const cloned = structuredClone(template.rule);
    cloned.id = `${template.id}-${rules.length + 1}`;
    commitRules([...rules, cloned]);
  };

  const updateRule = (idx, patch) => {
    const next = rules.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    commitRules(next);
  };

  const removeRule = idx => {
    commitRules(rules.filter((_, i) => i !== idx));
  };

  const updateAction = (ruleIdx, branch, actIdx, nextAct) => {
    const rule = rules[ruleIdx];
    const list = Array.isArray(rule[branch]) ? rule[branch] : [];
    const nextList = list.map((a, i) => (i === actIdx ? nextAct : a));
    updateRule(ruleIdx, { [branch]: nextList });
  };

  const addAction = (ruleIdx, branch) => {
    const rule = rules[ruleIdx];
    const list = Array.isArray(rule[branch]) ? rule[branch] : [];
    updateRule(ruleIdx, { [branch]: [...list, createDefaultAction('dialogue')] });
  };

  const removeAction = (ruleIdx, branch, actIdx) => {
    const rule = rules[ruleIdx];
    const list = Array.isArray(rule[branch]) ? rule[branch] : [];
    updateRule(ruleIdx, { [branch]: list.filter((_, i) => i !== actIdx) });
  };

  const moveAction = (ruleIdx, branch, actIdx, delta) => {
    const rule = rules[ruleIdx];
    const list = Array.isArray(rule[branch]) ? [...rule[branch]] : [];
    const target = actIdx + delta;
    if (target < 0 || target >= list.length) return;
    const [moved] = list.splice(actIdx, 1);
    list.splice(target, 0, moved);
    updateRule(ruleIdx, { [branch]: list });
  };

  const duplicateAction = (ruleIdx, branch, actIdx) => {
    const rule = rules[ruleIdx];
    const list = Array.isArray(rule[branch]) ? [...rule[branch]] : [];
    if (!list[actIdx]) return;
    list.splice(actIdx + 1, 0, structuredClone(list[actIdx]));
    updateRule(ruleIdx, { [branch]: list });
  };

  return (
    <div className="ps-visual-events" aria-label="Visual Trigger and Event Builder">
      <div className="ps-visual-events__header">
        <div>
          <h3 className="ps-visual-events__title">Visual Event Sheet</h3>
          <p className="ps-visual-events__sub">
            Build Condition → Action rules that compile directly into PixoScript (<code>.pxs</code>
            ).
          </p>
        </div>
        <div className="ps-visual-events__header-actions">
          {VISUAL_EVENT_TEMPLATES.map(tpl => (
            <Button
              key={tpl.id}
              variant="ghost"
              size="xs"
              onClick={() => addTemplateRule(tpl)}
              title={`Insert ${tpl.label} template`}
            >
              + {tpl.label}
            </Button>
          ))}
          <Button variant="primary" size="sm" onClick={addRule}>
            + Add Rule
          </Button>
        </div>
      </div>

      {isHandWritten && (
        <div className="ps-visual-events__notice" role="status">
          <span>
            This script is hand-written PixoScript. Adding a visual rule will replace it with a
            compiled event sheet (undoable via Ctrl+Z).
          </span>
          <Button variant="ghost" size="xs" onClick={addRule}>
            Initialize Visual Sheet
          </Button>
        </div>
      )}

      {rules.length === 0 && !isHandWritten && (
        <div className="ps-visual-events__empty">
          No event rules yet. Click <strong>+ Add Rule</strong> to wire dialogue, flags, VFX, or
          zone transitions without typing Lua.
        </div>
      )}

      {rules.map((rule, ruleIdx) => {
        const cond = rule.condition || { type: 'always', flag: 'flag', value: true };
        const needsKey = cond.type !== 'always';
        const needsValue = [
          'flag_eq',
          'flag_gte',
          'has_item',
          'state_eq',
          'state_gte',
          'has_status',
        ].includes(cond.type);
        const hasCondition = cond.type !== 'always';
        const keyPlaceholder =
          cond.type === 'has_item'
            ? 'item_id'
            : cond.type === 'has_status'
              ? 'character_id'
              : cond.type.startsWith('state_')
                ? 'state_key'
                : 'flag_key';
        const valPlaceholder =
          cond.type === 'has_item'
            ? 'min qty (1)'
            : cond.type === 'has_status'
              ? 'status_id'
              : 'expected value';

        const renderActionList = (branch, label) => {
          const list = Array.isArray(rule[branch]) ? rule[branch] : [];
          return list.map((act, actIdx) => (
            <div key={actIdx} className="ps-visual-events__action-card">
              <select
                aria-label={label}
                className="ps-visual-events__select"
                value={act.type}
                onChange={e =>
                  updateAction(ruleIdx, branch, actIdx, createDefaultAction(e.target.value))
                }
              >
                {EVENT_ACTIONS.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
              <ActionFields
                action={act}
                onChange={next => updateAction(ruleIdx, branch, actIdx, next)}
              />
              <Button
                variant="ghost"
                size="xs"
                disabled={actIdx === 0}
                onClick={() => moveAction(ruleIdx, branch, actIdx, -1)}
                title="Move action up"
              >
                ↑
              </Button>
              <Button
                variant="ghost"
                size="xs"
                disabled={actIdx === list.length - 1}
                onClick={() => moveAction(ruleIdx, branch, actIdx, 1)}
                title="Move action down"
              >
                ↓
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => duplicateAction(ruleIdx, branch, actIdx)}
                title="Duplicate action"
              >
                ⧉
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => removeAction(ruleIdx, branch, actIdx)}
                title="Remove action"
              >
                ✕
              </Button>
            </div>
          ));
        };

        return (
          <section key={rule.id || ruleIdx} className="ps-visual-events__rule">
            <div className="ps-visual-events__rule-head">
              <span className="ps-visual-events__rule-badge">Rule {ruleIdx + 1}</span>
              <input
                type="text"
                className="ps-visual-events__input ps-visual-events__input--grow"
                aria-label={`Rule ${ruleIdx + 1} name`}
                value={rule.name ?? ''}
                onChange={e => updateRule(ruleIdx, { name: e.target.value })}
              />
              <Button variant="ghost" size="xs" onClick={() => removeRule(ruleIdx)}>
                Remove
              </Button>
            </div>

            <div className="ps-visual-events__section">
              <div className="ps-visual-events__section-label">When (Condition)</div>
              <div className="ps-visual-events__row">
                <select
                  aria-label="Condition type"
                  className="ps-visual-events__select"
                  value={cond.type}
                  onChange={e =>
                    updateRule(ruleIdx, {
                      condition: { ...cond, type: e.target.value },
                    })
                  }
                >
                  {EVENT_CONDITIONS.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                {needsKey && (
                  <input
                    type="text"
                    className="ps-visual-events__input"
                    aria-label="Condition flag"
                    placeholder={keyPlaceholder}
                    value={cond.flag ?? ''}
                    onChange={e =>
                      updateRule(ruleIdx, {
                        condition: { ...cond, flag: e.target.value },
                      })
                    }
                  />
                )}
                {needsValue && (
                  <input
                    type="text"
                    className="ps-visual-events__input"
                    aria-label="Condition comparison value"
                    placeholder={valPlaceholder}
                    value={String(cond.value ?? '')}
                    onChange={e =>
                      updateRule(ruleIdx, {
                        condition: { ...cond, value: e.target.value },
                      })
                    }
                  />
                )}
              </div>
            </div>

            <div className="ps-visual-events__section">
              <div className="ps-visual-events__section-label">
                <span>Then (Actions)</span>
                <Button variant="ghost" size="xs" onClick={() => addAction(ruleIdx, 'actions')}>
                  + Action
                </Button>
              </div>
              {renderActionList('actions', 'Action type')}
            </div>

            {hasCondition && (
              <div className="ps-visual-events__section">
                <div className="ps-visual-events__section-label">
                  <span>Else (Optional)</span>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => addAction(ruleIdx, 'elseActions')}
                  >
                    + Else Action
                  </Button>
                </div>
                {renderActionList('elseActions', 'Else action type')}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
