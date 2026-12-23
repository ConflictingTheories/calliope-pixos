import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { VFX_TRIGGER_HOOKS } from './vfxTimelineUtils.js';

/**
 * Trigger wiring and database cross-reference panel for VFXSkillEditor.
 */
export default function VfxWiringPanel({
  triggers,
  usedBy,
  companionPxc,
  hasSkillsDb,
  hasItemsDb,
  newTriggerHook,
  newTriggerSource,
  onChangeHook,
  onChangeSource,
  onAddTrigger,
  onRemoveTrigger,
  onOpenAsset,
}) {
  return (
    <div className="vfx-wiring-panel">
      <div className="vfx-wiring-panel__head">
        <strong>Trigger Wiring &amp; Database Links</strong>
        <div className="ps-row-xs">
          {onOpenAsset && companionPxc && (
            <Button size="small" variant="ghost" onClick={() => onOpenAsset(companionPxc)}>
              <ExternalLink size={11} /> Cutaway .pxc
            </Button>
          )}
          {onOpenAsset && hasSkillsDb && (
            <Button size="small" variant="ghost" onClick={() => onOpenAsset('data/skills.json')}>
              <ExternalLink size={11} /> Skills DB
            </Button>
          )}
          {onOpenAsset && hasItemsDb && (
            <Button size="small" variant="ghost" onClick={() => onOpenAsset('data/items.json')}>
              <ExternalLink size={11} /> Items DB
            </Button>
          )}
        </div>
      </div>
      <div className="vfx-wiring-panel__add">
        <select
          aria-label="Trigger hook"
          className="ps-input"
          value={newTriggerHook}
          onChange={e => onChangeHook(e.target.value)}
        >
          {VFX_TRIGGER_HOOKS.map(h => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <input
          type="text"
          aria-label="Trigger source ID"
          className="ps-input"
          placeholder="skill_id / item_id / zone_trigger"
          value={newTriggerSource}
          onChange={e => onChangeSource(e.target.value)}
        />
        <Button size="small" variant="secondary" onClick={onAddTrigger}>
          <Plus size={11} /> Bind Trigger
        </Button>
      </div>
      {triggers.length > 0 && (
        <div className="vfx-wiring-panel__list">
          {triggers.map(tr => (
            <span key={tr.id} className="vfx-wiring-chip">
              <code>{tr.hook}</code> → <strong>{tr.sourceId}</strong>
              <button
                type="button"
                aria-label={`Remove ${tr.hook} trigger`}
                onClick={() => onRemoveTrigger(tr.id)}
              >
                <Trash2 size={10} />
              </button>
            </span>
          ))}
        </div>
      )}
      {usedBy && usedBy.length > 0 && (
        <div className="vfx-skill-editor__used-by">
          <span className="vfx-skill-editor__used-by-label">Referenced by:</span>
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
              >
                <ExternalLink size={11} /> {refLabel}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}
