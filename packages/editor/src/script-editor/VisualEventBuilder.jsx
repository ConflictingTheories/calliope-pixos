import { useMemo } from 'react';
import PropTypes from 'prop-types';
import { Button } from '@pixospritz/ui/studio';
import { VfxPicker } from '../shared/components/VfxPicker.jsx';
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
      return (
        <input
          type="text"
          className="ps-visual-events__input ps-visual-events__input--grow"
          aria-label="Audio path"
          placeholder="audio/sfx/chime.ogg"
          value={action.src ?? ''}
          onChange={e => patch({ src: e.target.value })}
        />
      );
    case 'show_banner':
      return (
        <input
          type="text"
          className="ps-visual-events__input ps-visual-events__input--grow"
          aria-label="Banner text"
          placeholder="Banner message…"
          value={action.text ?? ''}
          onChange={e => patch({ text: e.target.value })}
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
    default:
      return null;
  }
}

ActionFields.propTypes = {
  action: PropTypes.object.isRequired,
  onChange: PropTypes.func.isRequired,
};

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
    const cloned = JSON.parse(JSON.stringify(template.rule));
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
              appearance="subtle"
              size="xs"
              onClick={() => addTemplateRule(tpl)}
              title={`Insert ${tpl.label} template`}
            >
              + {tpl.label}
            </Button>
          ))}
          <Button appearance="primary" size="sm" onClick={addRule}>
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
          <Button appearance="subtle" size="xs" onClick={addRule}>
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
        const needsFlag = cond.type !== 'always';
        const needsValue = cond.type === 'flag_eq' || cond.type === 'flag_gte';
        const hasCondition = cond.type !== 'always';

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
              <Button appearance="ghost" size="xs" onClick={() => removeRule(ruleIdx)}>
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
                {needsFlag && (
                  <input
                    type="text"
                    className="ps-visual-events__input"
                    aria-label="Condition flag"
                    placeholder="flag_key"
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
                    placeholder="expected value"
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
                <Button appearance="subtle" size="xs" onClick={() => addAction(ruleIdx, 'actions')}>
                  + Action
                </Button>
              </div>
              {(rule.actions || []).map((act, actIdx) => (
                <div key={actIdx} className="ps-visual-events__action-card">
                  <select
                    aria-label="Action type"
                    className="ps-visual-events__select"
                    value={act.type}
                    onChange={e =>
                      updateAction(ruleIdx, 'actions', actIdx, createDefaultAction(e.target.value))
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
                    onChange={next => updateAction(ruleIdx, 'actions', actIdx, next)}
                  />
                  <Button
                    appearance="ghost"
                    size="xs"
                    onClick={() => removeAction(ruleIdx, 'actions', actIdx)}
                  >
                    ✕
                  </Button>
                </div>
              ))}
            </div>

            {hasCondition && (
              <div className="ps-visual-events__section">
                <div className="ps-visual-events__section-label">
                  <span>Else (Optional)</span>
                  <Button
                    appearance="subtle"
                    size="xs"
                    onClick={() => addAction(ruleIdx, 'elseActions')}
                  >
                    + Else Action
                  </Button>
                </div>
                {(rule.elseActions || []).map((act, actIdx) => (
                  <div key={actIdx} className="ps-visual-events__action-card">
                    <select
                      aria-label="Else action type"
                      className="ps-visual-events__select"
                      value={act.type}
                      onChange={e =>
                        updateAction(
                          ruleIdx,
                          'elseActions',
                          actIdx,
                          createDefaultAction(e.target.value)
                        )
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
                      onChange={next => updateAction(ruleIdx, 'elseActions', actIdx, next)}
                    />
                    <Button
                      appearance="ghost"
                      size="xs"
                      onClick={() => removeAction(ruleIdx, 'elseActions', actIdx)}
                    >
                      ✕
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

VisualEventBuilder.propTypes = {
  content: PropTypes.string,
  onChangeCode: PropTypes.func,
};
