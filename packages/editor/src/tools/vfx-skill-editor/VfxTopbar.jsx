import { ExternalLink, Link2, Sparkles } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { VFX_SKILL_PRESETS } from './vfxTimelineUtils.js';

/**
 * Single-row Studio topbar for `VFXSkillEditor` (file switcher, skill name,
 * preset loader, cross-asset links, drawer toggles, undo/redo, save & export).
 *
 * @param {object} props
 * @returns {JSX.Element}
 */
export default function VfxTopbar({
  documentPath,
  vfxFiles,
  skillName,
  tracks,
  triggersCount,
  companionPxc,
  hasSkillsDb,
  hasItemsDb,
  showLibrary,
  showPxfx,
  showWiring,
  showDsl,
  canUndo,
  canRedo,
  dirty,
  saveError,
  pxcSource,
  onSelectVfxFile,
  onOpenAsset,
  onCommitState,
  onSelectPreset,
  onToggleLibrary,
  onTogglePxfx,
  onToggleWiring,
  onToggleDsl,
  onUndo,
  onRedo,
  onSave,
  onExportPxc,
}) {
  return (
    <header className="vfx-skill-editor__topbar">
      <div className="vfx-skill-editor__identity">
        <Sparkles size={15} className="vfx-skill-editor__brand-icon" aria-hidden="true" />
        <span className="vfx-skill-editor__title">VFX &amp; Skill Studio</span>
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
          onChange={e => onCommitState(e.target.value, tracks, { debounced: true })}
          className="ps-input vfx-input--id-180"
        />
        <select
          aria-label="Load VFX preset"
          value=""
          onChange={e => {
            const presetName = e.target.value;
            if (presetName) onSelectPreset(presetName);
          }}
          className="ps-input vfx-input--id-148"
        >
          <option value="">Load preset…</option>
          {Object.keys(VFX_SKILL_PRESETS).map(name => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>

      <div className="vfx-skill-editor__actions">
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
          variant={showLibrary ? 'primary' : 'secondary'}
          aria-pressed={showLibrary}
          onClick={onToggleLibrary}
        >
          {showLibrary ? 'Hide Library' : 'Effect Library'}
        </Button>
        <Button
          size="small"
          variant={showPxfx ? 'primary' : 'secondary'}
          aria-pressed={showPxfx}
          onClick={onTogglePxfx}
          title="Author custom pixel VFX in PixoFX (.pxfx) assembly"
        >
          {showPxfx ? 'Hide .pxfx' : 'PixoFX (.pxfx)'}
        </Button>
        <Button
          size="small"
          variant={showWiring ? 'primary' : 'secondary'}
          aria-pressed={showWiring}
          onClick={onToggleWiring}
        >
          <Link2 size={11} /> Wiring ({triggersCount})
        </Button>
        <Button size="small" variant="ghost" aria-pressed={showDsl} onClick={onToggleDsl}>
          {showDsl ? 'Hide .pxc' : 'Show .pxc'}
        </Button>
        <span className="vfx-skill-editor__divider-v" aria-hidden="true" />
        <Button size="small" variant="ghost" disabled={!canUndo} onClick={onUndo}>
          Undo
        </Button>
        <Button size="small" variant="ghost" disabled={!canRedo} onClick={onRedo}>
          Redo
        </Button>
        {onSave && (
          <Button size="small" variant="primary" onClick={onSave}>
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
        {saveError && (
          <span role="alert" className="vfx-skill-editor__error">
            {saveError}
          </span>
        )}
      </div>
    </header>
  );
}
