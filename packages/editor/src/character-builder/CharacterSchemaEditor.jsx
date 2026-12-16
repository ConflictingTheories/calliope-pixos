import { useState } from 'react';
import PropTypes from 'prop-types';
import { ArrowLeft, Plus, Save, Sliders, Sparkles, Users } from 'lucide-react';
import { CANONICAL_LAYER_SLOTS, CHARACTER_SCHEMA_PRESETS } from 'pixospritz-specs';
import { resolveCharacterSchema } from 'pixospritz-core/engine/core/character/index.js';
import { Button, Input } from '@pixospritz/ui';
import { BYOC_TARGET_MODES, PLAYER_PARTY_MODES } from './characterModel.js';

/**
 * Renders the CharacterSchemaEditor component.
 * @param {{ schema: Record<string, any>, schemaDirty: boolean, onMutateSchema: Function, onSaveSchema: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function CharacterSchemaEditor({
  schema,
  schemaDirty,
  onMutateSchema,
  onSaveSchema,
  playerConfig,
  rosterEntries,
  onSavePlayerConfig,
  onOpenAsset,
  onOpenByocSettings,
  onBackToCharacter,
  standaloneSchemaFile = false,
}) {
  const [newEquipId, setNewEquipId] = useState('');
  const [newStatId, setNewStatId] = useState('');

  const startingParty = Array.isArray(playerConfig?.startingParty)
    ? playerConfig.startingParty
    : [];

  const updatePlayerField = patch => {
    onSavePlayerConfig?.({
      mode: playerConfig?.mode || 'single',
      defaultCharacterId: playerConfig?.defaultCharacterId || '',
      startingParty,
      maxPartySize: playerConfig?.maxPartySize || 4,
      allowLeaderSwap: playerConfig?.allowLeaderSwap !== false,
      showFollowersOnMap: Boolean(playerConfig?.showFollowersOnMap),
      byocTarget: playerConfig?.byocTarget || 'default_avatar',
      ...patch,
    });
  };

  return (
    <div className="char-schema">
      <div className="char-schema__banner">
        <div className="char-schema__banner-left">
          {!standaloneSchemaFile && onBackToCharacter && (
            <Button size="small" variant="ghost" onClick={onBackToCharacter}>
              <ArrowLeft size={13} /> Back to Character
            </Button>
          )}
          <div>
            <h3>Project-Wide Character Schema &amp; Player/Party Rules</h3>
            <p className="char-builder__hint">
              Applies to your entire game (<code>data/character-schema.json</code> &amp;{' '}
              <code>manifest.json → player</code>), not just one NPC.
            </p>
          </div>
        </div>
        <Button size="small" variant={schemaDirty ? 'primary' : 'secondary'} onClick={onSaveSchema}>
          <Save size={13} /> {schemaDirty ? 'Save Schema*' : 'Save Schema'}
        </Button>
      </div>

      {/* Section 1: Project Player, Party & BYOC Target (manifest.json -> player) */}
      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Users size={14} /> Player, Party &amp; Avatar Rules
          </h3>
          <div className="char-builder__row">
            <span className="char-scope-tag char-scope-tag--project">
              Project-Customizable · manifest.json
            </span>
            {onOpenByocSettings && (
              <Button size="small" variant="ghost" onClick={onOpenByocSettings}>
                <Sparkles size={12} /> BYOC Policy
              </Button>
            )}
          </div>
        </div>

        <div className="char-role__grid char-role__grid--2">
          {PLAYER_PARTY_MODES.map(m => (
            <button
              key={m.id}
              type="button"
              className={`char-role__option${playerConfig?.mode === m.id ? ' is-active' : ''}`}
              onClick={() => updatePlayerField({ mode: m.id })}
            >
              <strong>{m.label}</strong>
              <span>{m.description}</span>
            </button>
          ))}
        </div>

        <div className="char-builder__form-grid">
          <label className="char-builder__field">
            <span>Default Player / Fallback Avatar</span>
            <select
              className="ps-input"
              value={playerConfig?.defaultCharacterId || ''}
              onChange={e => updatePlayerField({ defaultCharacterId: e.target.value })}
            >
              <option value="">-- Select character --</option>
              {rosterEntries.map(r => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.id})
                </option>
              ))}
            </select>
          </label>

          <label className="char-builder__field">
            <span>Max Party Size</span>
            <input
              type="number"
              className="ps-input"
              min={1}
              max={12}
              value={playerConfig?.maxPartySize ?? 4}
              onChange={e =>
                updatePlayerField({
                  maxPartySize: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                })
              }
            />
          </label>

          <label className="char-builder__field">
            <span>
              BYOC (.pxa) Application Target ({playerConfig?.byocEnabled ? 'Enabled' : 'Disabled'})
            </span>
            <select
              className="ps-input"
              value={playerConfig?.byocTarget || 'default_avatar'}
              onChange={e => updatePlayerField({ byocTarget: e.target.value })}
            >
              {BYOC_TARGET_MODES.map(m => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="char-role__flags">
          <label className="char-builder__check">
            <input
              type="checkbox"
              checked={playerConfig?.allowLeaderSwap !== false}
              onChange={e => updatePlayerField({ allowLeaderSwap: e.target.checked })}
            />
            <span>Allow swapping active party leader</span>
          </label>
          <label className="char-builder__check">
            <input
              type="checkbox"
              checked={Boolean(playerConfig?.showFollowersOnMap)}
              onChange={e => updatePlayerField({ showFollowersOnMap: e.target.checked })}
            />
            <span>Show party followers trailing on maps</span>
          </label>
        </div>

        <div>
          <span className="char-builder__hint">
            Starting Party Order (first member is the starting leader):
          </span>
          <div className="char-builder__chips" style={{ marginTop: 6 }}>
            {startingParty.map((id, idx) => (
              <span key={`${id}-${idx}`} className="char-builder__chip">
                {idx === 0 ? '★ ' : `#${idx + 1} `}
                {rosterEntries.find(r => r.id === id)?.name || id}
                <button
                  type="button"
                  onClick={() =>
                    updatePlayerField({
                      startingParty: startingParty.filter(item => item !== id),
                    })
                  }
                  aria-label={`Remove ${id} from starting party`}
                >
                  ×
                </button>
              </span>
            ))}
            <select
              className="ps-input"
              style={{ width: 'auto', minWidth: 180 }}
              aria-label="Add character to starting party"
              defaultValue=""
              onChange={e => {
                const val = e.target.value;
                if (!val) return;
                if (!startingParty.includes(val)) {
                  updatePlayerField({ startingParty: [...startingParty, val] });
                }
                e.target.value = '';
              }}
            >
              <option value="">+ Add starting party member…</option>
              {rosterEntries
                .filter(r => !startingParty.includes(r.id))
                .map(r => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.id})
                  </option>
                ))}
            </select>
          </div>
        </div>
      </section>

      {/* Section 2: Genre Starter Preset */}
      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sliders size={14} /> Schema Starter Preset
          </h3>
          <span className="char-scope-tag char-scope-tag--project">Project-Customizable</span>
        </div>
        <p className="char-builder__hint">
          Pick a genre starter preset, then add or remove equipment slots and stats freely.
        </p>
        <div className="char-builder__row" style={{ flexWrap: 'wrap' }}>
          {Object.values(CHARACTER_SCHEMA_PRESETS).map(preset => (
            <Button
              key={preset.preset}
              size="small"
              variant={schema.preset === preset.preset ? 'primary' : 'secondary'}
              onClick={() => onMutateSchema(resolveCharacterSchema(preset.preset))}
            >
              {preset.label}
            </Button>
          ))}
        </div>
      </section>

      {/* Section 3: Customizable Equipment Slots & Stats */}
      <div className="char-schema__two-col">
        <section className="char-builder__card">
          <div className="char-role__section-head">
            <h3>Equipment Slots ({schema.equipmentSlots?.length || 0})</h3>
            <span className="char-scope-tag char-scope-tag--project">Customizable</span>
          </div>
          <div className="char-builder__chips">
            {(schema.equipmentSlots || []).map(slot => (
              <span key={slot.id} className="char-builder__chip">
                {slot.label} ({slot.id} → {slot.visualSlot || slot.id})
                <button
                  type="button"
                  onClick={() =>
                    onMutateSchema(prev => ({
                      ...prev,
                      equipmentSlots: prev.equipmentSlots.filter(s => s.id !== slot.id),
                    }))
                  }
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="char-builder__row">
            <Input
              value={newEquipId}
              onChange={e => setNewEquipId(e.target.value)}
              placeholder="New slot id (e.g. ring, charm)"
            />
            <Button
              size="small"
              variant="secondary"
              onClick={() => {
                const clean = newEquipId
                  .trim()
                  .toLowerCase()
                  .replace(/[^a-z0-9_]/g, '_');
                if (!clean) return;
                onMutateSchema(prev => ({
                  ...prev,
                  equipmentSlots: [
                    ...(prev.equipmentSlots || []),
                    { id: clean, label: clean, categories: [clean], visualSlot: 'accessory' },
                  ],
                }));
                setNewEquipId('');
              }}
            >
              <Plus size={12} /> Add
            </Button>
          </div>
        </section>

        <section className="char-builder__card">
          <div className="char-role__section-head">
            <h3>Stats ({schema.stats?.length || 0})</h3>
            <span className="char-scope-tag char-scope-tag--project">Customizable</span>
          </div>
          <div className="char-builder__chips">
            {(schema.stats || []).map(st => (
              <span key={st.id} className="char-builder__chip">
                {st.label} ({st.id})
                <button
                  type="button"
                  onClick={() =>
                    onMutateSchema(prev => ({
                      ...prev,
                      stats: prev.stats.filter(s => s.id !== st.id),
                    }))
                  }
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="char-builder__row">
            <Input
              value={newStatId}
              onChange={e => setNewStatId(e.target.value)}
              placeholder="New stat id (e.g. luck, poise)"
            />
            <Button
              size="small"
              variant="secondary"
              onClick={() => {
                const clean = newStatId
                  .trim()
                  .toLowerCase()
                  .replace(/[^a-z0-9_]/g, '_');
                if (!clean) return;
                onMutateSchema(prev => ({
                  ...prev,
                  stats: [
                    ...(prev.stats || []),
                    { id: clean, label: clean.toUpperCase(), default: 10, min: 0 },
                  ],
                }));
                setNewStatId('');
              }}
            >
              <Plus size={12} /> Add
            </Button>
          </div>
        </section>
      </div>

      {/* Section 4: Engine-Standard Overlay Layer Z-Order + Status DB Link */}
      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3>Canonical Overlay Slots (for Modular &amp; .pxa Compatibility)</h3>
          <span className="char-scope-tag char-scope-tag--engine">Engine-Standard</span>
        </div>
        <p className="char-builder__hint">
          These canonical layer names ensure modular overlays and portable <code>.pxa</code> avatars
          sort consistently across all 8 directions. Characters set to{' '}
          <strong>Fixed Creator Art</strong> ignore these slots completely.
        </p>
        <div className="char-builder__chips">
          {(schema.layerSlots || CANONICAL_LAYER_SLOTS).map(slot => (
            <span key={slot.id} className="char-builder__chip">
              {slot.label || slot.id} (<code>{slot.id}</code>)
            </span>
          ))}
        </div>
      </section>

      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3>Status Templates (Single Source of Truth: data/statuses.json)</h3>
          {onOpenAsset && (
            <Button
              size="small"
              variant="primary"
              onClick={() => onOpenAsset('data/statuses.json')}
            >
              Edit Statuses in RPG Database →
            </Button>
          )}
        </div>
        <div className="char-builder__chips">
          {(schema.statuses || []).map(st => (
            <span key={st.id} className="char-builder__chip">
              {st.name || st.id} ({st.category || 'status'})
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}

CharacterSchemaEditor.propTypes = {
  schema: PropTypes.object.isRequired,
  schemaDirty: PropTypes.bool,
  onMutateSchema: PropTypes.func.isRequired,
  onSaveSchema: PropTypes.func.isRequired,
  playerConfig: PropTypes.object,
  rosterEntries: PropTypes.array.isRequired,
  onSavePlayerConfig: PropTypes.func,
  onOpenAsset: PropTypes.func,
  onOpenByocSettings: PropTypes.func,
  onBackToCharacter: PropTypes.func,
  standaloneSchemaFile: PropTypes.bool,
};
