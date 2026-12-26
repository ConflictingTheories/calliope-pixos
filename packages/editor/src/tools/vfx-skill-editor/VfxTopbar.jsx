import { Code2, ExternalLink, Film, Link2, Sparkles } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { VFX_SKILL_PRESETS } from './vfxTimelineUtils.js';

/**
 * Clean Studio topbar for `VFXSkillEditor` with dedicated Studio mode tabs
 * (`Timeline & Stage`, `PixoFX (.pxfx)`, `Wiring & .pxc`), skill identity,
 * contextual timeline actions, save, and export.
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
  studioTab,
  onChangeStudioTab,
  showLibrary,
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
  onToggleDsl,
  showLocalUndoRedo = true,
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

      <div
        className="vfx-skill-editor__mode-tabs"
        role="tablist"
        aria-label="VFX Studio workspaces"
      >
        <button
          type="button"
          role="tab"
          aria-selected={studioTab === 'timeline'}
          className={`vfx-skill-editor__mode-tab${studioTab === 'timeline' ? ' is-active' : ''}`}
          onClick={() => onChangeStudioTab('timeline')}
        >
          <Film size={13} aria-hidden="true" />
          Timeline &amp; Stage
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={studioTab === 'pxfx'}
          className={`vfx-skill-editor__mode-tab${studioTab === 'pxfx' ? ' is-active' : ''}`}
          title="Full-workspace PixoFX (.pxfx) pixel shader & assembly workshop"
          onClick={() => onChangeStudioTab('pxfx')}
        >
          <Code2 size={13} aria-hidden="true" />
          PixoFX (.pxfx)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={studioTab === 'wiring'}
          className={`vfx-skill-editor__mode-tab${studioTab === 'wiring' ? ' is-active' : ''}`}
          onClick={() => onChangeStudioTab('wiring')}
        >
          <Link2 size={13} aria-hidden="true" />
          Wiring &amp; .pxc
          {triggersCount > 0 && (
            <span className="vfx-skill-editor__mode-badge">{triggersCount}</span>
          )}
        </button>
      </div>

      <div className="vfx-skill-editor__actions">
        {studioTab === 'timeline' && (
          <>
            <Button
              size="small"
              variant={showLibrary ? 'primary' : 'secondary'}
              aria-pressed={showLibrary}
              onClick={onToggleLibrary}
            >
              {showLibrary ? 'Hide Library' : 'Effect Library'}
            </Button>
            <Button size="small" variant="ghost" aria-pressed={showDsl} onClick={onToggleDsl}>
              {showDsl ? 'Hide .pxc' : 'Show .pxc'}
            </Button>
          </>
        )}
        {studioTab === 'wiring' && onOpenAsset && companionPxc && (
          <Button
            size="small"
            variant="ghost"
            onClick={() => onOpenAsset(companionPxc)}
            title={`Open ${companionPxc}`}
          >
            <ExternalLink size={11} /> Cutaway .pxc
          </Button>
        )}
        {studioTab === 'wiring' && onOpenAsset && hasSkillsDb && (
          <Button
            size="small"
            variant="ghost"
            onClick={() => onOpenAsset('data/skills.json')}
            title="Open Skills Database"
          >
            <ExternalLink size={11} /> Skills DB
          </Button>
        )}
        {studioTab === 'wiring' && onOpenAsset && hasItemsDb && (
          <Button
            size="small"
            variant="ghost"
            onClick={() => onOpenAsset('data/items.json')}
            title="Open Items Database"
          >
            <ExternalLink size={11} /> Items DB
          </Button>
        )}
        {showLocalUndoRedo && (
          <>
            <span className="vfx-skill-editor__divider-v" aria-hidden="true" />
            <Button size="small" variant="ghost" disabled={!canUndo} onClick={onUndo}>
              Undo
            </Button>
            <Button size="small" variant="ghost" disabled={!canRedo} onClick={onRedo}>
              Redo
            </Button>
          </>
        )}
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
